import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextVersion, plan, route } from './release-train.mjs';
import { promote } from './promote-control-room.mjs';
import config from '../release.config.cjs';
import { generateNotes } from '@semantic-release/release-notes-generator';

test('the release preset renders the commit description as well as the version', async () => {
  const [, options] = config.plugins.find(([name]) => name === '@semantic-release/release-notes-generator');
  const notes = await generateNotes(options, {
    cwd: process.cwd(),
    options: { repositoryUrl: 'https://github.com/owner/repo.git' },
    commits: [{ hash: 'a'.repeat(40), message: 'fix(cli): retry missing tags' }],
    lastRelease: { version: '0.1.0', gitTag: 'v0.1.0' },
    nextRelease: { version: '0.1.1', gitTag: 'v0.1.1' },
    logger: { log() {} },
  });
  assert.match(notes, /0\.1\.1/);
  assert.match(notes, /retry missing tags/);
});

test('the generated changelog commit skips CI so it cannot re-enter the promotion gate', () => {
  const [, options] = config.plugins.find(([name]) => name === '@semantic-release/git');
  assert.match(options.message.split('\n')[0], /\[skip ci\]/);
});

test('main accepts only the current internal snapshot and rejects direct, stale and fork PRs', () => {
  const pr = { base: 'main', head: 'release/control-room', internal: true, sha: 'a', integrated: 'a' };
  assert.equal(route(pr), 'promotion');
  for (const change of [{ head: 'feat/x' }, { internal: false }, { sha: 'b' }, { base: 'other' }, { base: 'control-room' }]) {
    assert.throws(() => route({ ...pr, ...change }));
  }
  assert.equal(route({ base: 'control-room', head: 'feat/x' }), 'integration');
  assert.equal(nextVersion('v1.2.3', 'major'), 'v2.0.0');
  assert.equal(nextVersion('v1.2.3', 'patch'), 'v1.2.4');
  assert.throws(() => nextVersion('v1.2.3', 'unknown'));
});

test('one integration batch creates, refreshes and retires one promotion without publishing', async t => {
  const original = process.cwd();
  const directory = mkdtempSync(join(tmpdir(), 'release-train-'));
  t.after(() => { process.chdir(original); rmSync(directory, { recursive: true, force: true }); });
  process.chdir(directory);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim();
  const commit = message => {
    git('commit', '--allow-empty', '-m', message);
    git('update-ref', 'refs/remotes/origin/control-room', 'HEAD');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-b', 'main');
  commit('ci(repo): initialize');
  git('tag', 'v0.2.1');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('switch', '-c', 'control-room');
  const calls = [];
  let open;
  let previous;
  const gh = (...args) => {
    if (args[0] === 'pr') return JSON.stringify(open ? [open] : []);
    if (args[1].includes('matching-refs')) return JSON.stringify(previous
      ? [{ ref: 'refs/heads/release/control-room', object: { sha: previous } }] : []);
    calls.push(args);
    return 'ok';
  };
  const edits = [];
  const run = event => promote('owner/repo', event, gh, (...args) => edits.push(args));
  await run('schedule');
  commit('docs(repo): update guide');
  assert.equal((await plan('origin/main', 'HEAD')).version, null);
  const first = commit('fix(app): correct result');
  await run('push');
  assert.equal(calls.length, 0);
  await run('schedule');
  assert.equal(calls.length, 2);
  assert(calls[0].includes('sha=' + first));
  assert(calls[1].includes('title=ci(release): promote v0.2.2'));
  previous = first;
  open = { number: 4, isCrossRepository: false, title: 'ci(release): promote v0.2.2',
    body: calls[1].find(arg => arg.startsWith('body=')).slice(5) };
  await run('workflow_dispatch');
  assert.equal(calls.length, 2);
  assert.equal(edits.length, 0);
  const second = commit('feat(app): add export');
  await run('push');
  assert.equal(calls.length, 3);
  assert(calls[2].includes('force=false') && calls[2].includes('sha=' + second));
  assert.equal(edits.length, 1);
  assert(edits[0].includes('repos/owner/repo/pulls/4') && edits[0].includes('title=ci(release): promote v0.3.0'));
  assert(edits[0].some(arg => arg.startsWith('body=') && arg.includes(second)));
  const verify = () => execFileSync(process.execPath, [fileURLToPath(new URL('./release-train.mjs', import.meta.url)),
    'verify-merge'], { stdio: 'pipe' });
  assert.throws(verify);
  git('switch', 'main');
  git('merge', '--no-ff', 'control-room', '-m', 'Merge promotion');
  verify();
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  await run('workflow_dispatch');
  assert.equal(calls.length, 3);
  assert.equal(edits.length, 1);
  assert.equal(git('tag'), 'v0.2.1');
});
