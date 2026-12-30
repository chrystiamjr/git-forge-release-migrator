import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { plan } from './release-train.mjs';

const cli = token => (...args) => execFileSync('gh', args, {
  encoding: 'utf8', env: { ...process.env, GH_TOKEN: token },
}).trim();
const branch = 'release/control-room';

export async function promote(repo, event, gh, edit) {
  const prefix = 'repos/' + repo;
  const open = JSON.parse(gh('pr', 'list', '--repo', repo, '--state', 'open', '--base', 'main',
    '--head', branch, '--json', 'number,isCrossRepository,title,body')).filter(pr => !pr.isCrossRepository);
  if (open.length > 1) throw new Error('Multiple promotion PRs');
  if (event === 'push' && !open.length) return 'Waiting for scheduled or manual promotion';
  const batch = await plan('origin/main', 'origin/control-room');
  if (!batch) return 'No changes to promote';
  const { sha, version, summary } = batch;
  const ref = 'refs/heads/' + branch;
  const existing = JSON.parse(gh('api', prefix + '/git/matching-refs/heads/' + branch)).find(item => item.ref === ref);
  if (existing && existing.object.sha !== sha) {
    gh('api', '--method', 'PATCH', prefix + '/git/' + ref, '-f', 'sha=' + sha, '-F', 'force=false');
  } else if (!existing) {
    gh('api', '--method', 'POST', prefix + '/git/refs', '-f', 'ref=' + ref, '-f', 'sha=' + sha);
  }
  const title = 'ci(release): promote ' + (version || 'changes without a version bump');
  const body = ['## Summary', 'Control Room snapshot `' + sha + '`', '## Context',
    'Projected version ' + (version || 'unchanged') + '. The merge to main determines publication.',
    '## What Changed', 'Latest 50 non-merge commits', '```text',
    summary.replaceAll('`', "'").replaceAll('@', '@\u200b').slice(0, 12000), '```',
    '## Why It Matters', 'Review the batch as a single release candidate.',
    '## Expected Results', 'Check the full diff, validation and acceptance evidence for this revision.',
    '## Additional Notes', 'Use a merge commit after human review. Do not squash or rebase.'].join('\n\n');
  const path = prefix + '/pulls';
  const fields = ['-f', 'title=' + title, '-f', 'body=' + body, '--jq', '.html_url'];
  if (open.length) {
    const [pr] = open;
    if (pr.title === title && pr.body === body) return 'Promotion PR already current';
    // Use the workflow token only for metadata so edited cannot cancel the synchronize run.
    return edit('api', '--method', 'PATCH', path + '/' + pr.number, ...fields);
  }
  return gh('api', '--method', 'POST', path, '-f', 'head=' + branch, '-f', 'base=main', ...fields);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { GITHUB_REPOSITORY, GITHUB_EVENT_NAME, GH_TOKEN, PR_EDIT_TOKEN } = process.env;
  if (!GH_TOKEN || !PR_EDIT_TOKEN) throw new Error('Missing promotion credentials');
  console.log(await promote(GITHUB_REPOSITORY, GITHUB_EVENT_NAME, cli(GH_TOKEN), cli(PR_EDIT_TOKEN)));
}
