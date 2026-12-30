import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();
const integration = 'origin/control-room';

export function route({ base, head, internal, sha, integrated }) {
  if (base === 'control-room') {
    if (internal && ['main', 'release/control-room'].includes(head)) throw new Error('Reserved promotion source');
    return 'integration';
  }
  if (base !== 'main' || !internal || head !== 'release/control-room' || !sha || sha !== integrated) {
    throw new Error('Target control-room first. Only the current internal release/control-room snapshot can enter main.');
  }
  return 'promotion';
}

export function nextVersion(tag, bump) {
  const [major, minor, patch] = tag.slice(1).split('.').map(Number);
  if (bump === 'major') return `v${major + 1}.0.0`;
  if (bump === 'minor') return `v${major}.${minor + 1}.0`;
  if (bump === 'patch') return `v${major}.${minor}.${patch + 1}`;
  if (bump == null) return null;
  throw new Error('Unsupported release type');
}

export async function plan(base, head) {
  const sha = git('rev-parse', '--verify', head + '^{commit}');
  const range = base + '..' + sha;
  if (git('rev-list', '--count', range) === '0') return null;
  const tag = git('tag', '--merged', base, '--sort=-version:refname').split('\n')
    .find(value => /^v\d+\.\d+\.\d+$/.test(value));
  const history = git('log', '-z', '--format=%H%x00%B', tag ? tag + '..' + sha : sha).split('\0');
  const commits = [];
  for (let i = 0; i + 1 < history.length; i += 2) commits.push({ hash: history[i], message: history[i + 1] });
  const { classify } = await import('./release-policy.mjs');
  const bump = await classify(commits);
  const version = nextVersion(tag || 'v0.0.0', bump);
  const summary = git('log', '--no-merges', '-50', '--format=%h %s', range);
  return { sha, version, summary };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { BASE, SOURCE, SOURCE_REPO, GITHUB_REPOSITORY, PR_SHA } = process.env;
  if (process.argv[2] === 'guard') {
    console.log(route({ base: BASE, head: SOURCE, internal: !!SOURCE_REPO && SOURCE_REPO === GITHUB_REPOSITORY,
      sha: PR_SHA, integrated: BASE === 'main' ? git('rev-parse', integration) : null }));
  } else if (process.argv[2] === 'verify-merge') {
    const parents = git('show', '-s', '--format=%P', 'HEAD').split(' ');
    if (parents.length !== 2) throw new Error('Promotion requires a merge commit');
    git('merge-base', '--is-ancestor', parents[1], integration);
    if (git('rev-list', '--count', parents[0] + '..' + parents[1]) === '0') throw new Error('Empty promotion');
  } else if (process.argv[2] === 'plan') {
    console.log(JSON.stringify(await plan('origin/main', integration)));
  } else throw new Error('Expected guard, verify-merge or plan');
}
