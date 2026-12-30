import { setTimeout as delay } from 'node:timers/promises';
import { githubList } from './ticket-pr-api.mjs';
import { activeHumanDecision } from './ticket-pr-policy.mjs';

const COMMIT_CLOCK_SKEW_MS = 2000;
const recordPrefix = (config, pull) => `gfrm-review-binding:${config.repository}:${pull.number}:`;

async function readHeadChecks(api, config, pull) {
  const runs = await githubList(api, `/repos/${config.repository}/commits/${pull.head.sha}/check-runs?filter=all`);
  return runs.filter((run) => run.app?.slug === 'github-actions' && run.head_sha === pull.head.sha);
}

function reviewBindings(runs, config, pull) {
  const bindings = [];
  for (const run of runs) {
    if (run.status !== 'completed' || run.conclusion !== 'success') continue;
    if (!run.external_id?.startsWith(recordPrefix(config, pull))) continue;
    let binding;
    try { binding = JSON.parse(run.output?.summary); } catch { continue; }
    if (!binding || typeof binding !== 'object') continue;
    if (!Number.isSafeInteger(binding.comment_id) || binding.comment_id < 1 || binding.head_sha !== pull.head.sha) continue;
    if (run.external_id !== `${recordPrefix(config, pull)}${binding.comment_id}` || run.name !== `human-review-record-${binding.comment_id}`) continue;
    if (!Number.isFinite(Date.parse(binding.recorded_at)) || !Number.isFinite(Date.parse(binding.comment_created_at)) || Date.parse(binding.recorded_at) < Date.parse(binding.comment_created_at)) continue;
    bindings.push(binding);
  }
  return bindings;
}

export async function readReviewBindings(api, config, pull) {
  return reviewBindings(await readHeadChecks(api, config, pull), config, pull);
}

export async function readHumanDecision(api, config, pull, comments) {
  const bindings = comments.some((comment) => comment.body?.trim() === '/reviewed') ? await readReviewBindings(api, config, pull) : [];
  return activeHumanDecision(comments, pull.head.sha, config.humanReviewers, bindings);
}

export async function captureReviewBinding(api, config, pull, event) {
  const source = event.comment;
  if (event.action !== 'created' || !event.issue?.pull_request || source?.body?.trim() !== '/reviewed') return;
  if (!Number.isSafeInteger(source.id) || source.id < 1) return;
  if (pull.head.repo?.full_name !== config.repository || !pull.head.ref) return;
  const comment = await api.gh(`/repos/${config.repository}/issues/comments/${source.id}`);
  if (comment.id !== source.id || comment.issue_url !== `https://api.github.com/repos/${config.repository}/issues/${pull.number}`) return;
  if (comment.body?.trim() !== '/reviewed' || comment.created_at !== source.created_at || comment.updated_at !== source.updated_at) return;
  // This only validates the human identity; it never writes a human command.
  if (!activeHumanDecision([{ ...comment, body: `/reviewed ${pull.head.sha}` }], pull.head.sha, config.humanReviewers)) return;
  const reviewedAt = Date.parse(comment.created_at);
  if (!Number.isFinite(reviewedAt)) return;
  const checks = await readHeadChecks(api, config, pull);
  if (reviewBindings(checks, config, pull).some((binding) => binding.comment_id === comment.id)) return;
  // An older commit can be pushed after the comment. Require prior GitHub evidence for this PR and SHA.
  const seenBeforeReview = checks.some((run) => Date.parse(run.started_at) < reviewedAt &&
    run.pull_requests?.some((pr) => pr.number === pull.number && pr.head?.sha === pull.head.sha));
  if (!seenBeforeReview) return;
  const revision = await api.gh(`/repos/${config.repository}/commits/${pull.head.sha}`);
  const committedAt = Date.parse(revision.commit?.committer?.date);
  if (revision.sha !== pull.head.sha || !Number.isFinite(committedAt) || committedAt > reviewedAt + COMMIT_CLOCK_SKEW_MS) return;
  // A force push can restore a SHA whose commit and checks both predate the review.
  const ref = `refs/heads/${pull.head.ref}`;
  const [latest] = await api.gh(`/repos/${config.repository}/activity?ref=${encodeURIComponent(ref)}&direction=desc&per_page=1`);
  const pushedAt = Date.parse(latest?.timestamp);
  if (latest?.ref !== ref || latest.after !== pull.head.sha || !Number.isFinite(pushedAt) || pushedAt >= reviewedAt) return;
  const fresh = await api.gh(`/repos/${config.repository}/pulls/${pull.number}`);
  if (fresh.state !== 'open' || fresh.merged || fresh.head.sha !== pull.head.sha) return;
  if (fresh.head.ref !== pull.head.ref || fresh.head.repo?.full_name !== config.repository) return;
  if (fresh.base?.repo?.full_name !== config.repository || fresh.base.ref !== pull.base.ref || !config.targetBranches.includes(fresh.base.ref)) return;
  const binding = { comment_id: comment.id, comment_created_at: comment.created_at, head_sha: pull.head.sha, recorded_at: new Date().toISOString() };
  await api.gh(`/repos/${config.repository}/check-runs`, 'POST', {
    name: `human-review-record-${comment.id}`, head_sha: pull.head.sha,
    external_id: `${recordPrefix(config, pull)}${comment.id}`, status: 'completed', conclusion: 'success',
    output: { title: `Human review recorded for ${pull.head.sha}`, summary: JSON.stringify(binding) },
  });
  // A newly created check may take a moment to appear in the commit's check list.
  // Only retry the read for this immutable head. Never post a second receipt here.
  for (const wait of [0, 250, 1000]) {
    if (wait) await delay(wait);
    const matches = (await readReviewBindings(api, config, pull)).filter(row => row.comment_id === comment.id);
    if (matches.length === 1) return;
    if (matches.length > 1) break;
  }
  throw new Error('Automatic human review binding not verified');
}
