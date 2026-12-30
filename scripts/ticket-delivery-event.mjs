#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApi, githubList } from './ticket-pr-api.mjs';
import { captureReviewBinding, readHumanDecision } from './ticket-human-review.mjs';

export function eventNumber(event, repository) {
  if (event.repository?.full_name !== repository) throw new Error('Untrusted delivery event repository');
  if (event.issue && !event.issue.pull_request) return null;
  const run = event.workflow_run;
  if (run && (run.event !== 'pull_request' || run.pull_requests?.length !== 1)) return null;
  const number = run?.pull_requests[0].number || event.pull_request?.number || event.issue?.number;
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Invalid PR event number');
  return number;
}

export async function publishCheck(api, config, pull, name, passed, summary) {
  const external = `gfrm-delivery:${pull.number}:${pull.head.sha}:${name}`;
  const prefix = `/repos/${config.repository}`;
  const runs = await githubList(api, `${prefix}/commits/${pull.head.sha}/check-runs`);
  const existing = runs.filter((run) => run.external_id === external && run.app?.slug === 'github-actions');
  if (existing.length > 1) throw new Error('Duplicate owned delivery checks; reconcile');
  const body = {
    name, head_sha: pull.head.sha, external_id: external, status: 'completed', conclusion: passed ? 'success' : 'failure',
    output: { title: passed ? `${name} satisfied` : `${name} pending`, summary },
  };
  if (existing.length) delete body.head_sha;
  await api.gh(`${prefix}/check-runs${existing.length ? `/${existing[0].id}` : ''}`, existing.length ? 'PATCH' : 'POST', body);
}

export async function handleEvent(api, config, event) {
  const number = eventNumber(event, config.repository);
  if (!number) return { status: 'not_applicable' };
  const observedPull = await api.gh(`/repos/${config.repository}/pulls/${number}`);
  if (!config.targetBranches.includes(observedPull.base?.ref) || observedPull.base.repo.full_name !== config.repository ||
      observedPull.state !== 'open' || (event.workflow_run && observedPull.head.sha !== event.workflow_run.head_sha)) {
    return {status: 'not_applicable'};
  }
  console.log('Checking human review receipt for PR %d at %s', number, observedPull.head.sha);
  await captureReviewBinding(api, config, observedPull, event);
  const pull = await api.gh(`/repos/${config.repository}/pulls/${number}`);
  if (pull.state !== 'open' || pull.base?.ref !== observedPull.base.ref || pull.base.repo?.full_name !== config.repository || pull.head.sha !== observedPull.head.sha) {
    return {status: 'not_applicable'};
  }
  console.log('Reading live comments and review bindings for PR %d at %s', number, pull.head.sha);
  const comments = await githubList(api, `/repos/${config.repository}/issues/${number}/comments`);
  const decision = await readHumanDecision(api, config, pull, comments);
  console.log('Publishing human-review for PR %d at %s (%s)', number, pull.head.sha, decision ? 'reviewed' : 'pending');
  await publishCheck(api, config, pull, 'human-review', !!decision,
    decision ? `Human decision: ${decision.url}\nReviewed head: ${decision.head_sha}`
      : `Maintainer must review current head ${pull.head.sha} and personally post /reviewed (automatic SHA capture) or /reviewed ${pull.head.sha}. Fork PRs require the explicit SHA. For automatic capture on same-repository PRs, post a new comment after a check starts for the current head. Bot approval is auxiliary; merge remains manual.`);
  return {status: decision ? 'reviewed' : 'pending', head_sha: pull.head.sha};
}

export async function main() {
  const config = JSON.parse(await readFile(new URL('../.github/ticket-delivery.json', import.meta.url), 'utf8'));
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const result = await handleEvent(createApi(), config, event);
  console.log(JSON.stringify(result));
}

if (process.argv[1] && process.argv[1] !== '-' && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  main().catch(error => {
    const detail = /^(API request failed \(\d{3}\)|Automatic human review binding not verified|Duplicate owned delivery checks; reconcile)$/.test(error.message)
      ? error.message : 'See the last verification stage above';
    console.error('Could not verify the GitHub human-review decision. ' + detail);
    process.exitCode = 1;
  });
}
