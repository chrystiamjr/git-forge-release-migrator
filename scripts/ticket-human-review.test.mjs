import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { captureReviewBinding, readHumanDecision, readReviewBindings } from './ticket-human-review.mjs';
import { activeHumanDecision } from './ticket-pr-policy.mjs';
import { handleEvent } from './ticket-delivery-event.mjs';

const config = JSON.parse(await readFile(new URL('../.github/ticket-delivery.json', import.meta.url), 'utf8'));
const head = 'a'.repeat(40);

function fixture() {
  const comment = { id: 42, body: '/reviewed', user: { type: 'User', login: 'chrystiamjr' }, author_association: 'OWNER',
    created_at: '2026-10-09T12:00:00Z', updated_at: '2026-10-09T12:00:00Z', html_url: 'https://github.com/example/comment/42',
    issue_url: `https://api.github.com/repos/${config.repository}/issues/72` };
  const pull = { number: 72, state: 'open', merged: false, body: 'Process plan: LOCAL-optional-review-sha', updated_at: comment.created_at,
    head: { sha: head, ref: 'fix/review', repo: { full_name: config.repository } },
    base: { ref: 'main', repo: { full_name: config.repository } } };
  const activity = [{ ref: 'refs/heads/fix/review', after: head, timestamp: '2026-10-09T11:58:30Z' }];
  const revision = { sha: head, commit: { committer: { date: '2026-10-09T11:58:00Z' } } };
  const check = { app: { slug: 'github-actions' }, head_sha: head, started_at: '2026-10-09T11:59:00Z',
    pull_requests: [{ number: pull.number, head: { sha: head } }] };
  const runs = [];
  const writes = [];
  const api = { async gh(path, method, body) {
    if (method === 'POST') {
      writes.push(body);
      runs.push({ ...body, id: runs.length + 1, app: { slug: 'github-actions' } });
      return runs.at(-1);
    }
    if (method === 'PATCH') { Object.assign(runs.find((run) => path.endsWith(`/${run.id}`)), body); return {}; }
    if (path.includes('/check-runs')) return { check_runs: [check, ...runs].filter((run) => run.head_sha === pull.head.sha) };
    if (path === `/repos/${config.repository}/commits/${pull.head.sha}`) return structuredClone(revision);
    if (path === `/repos/${config.repository}/activity?ref=refs%2Fheads%2Ffix%2Freview&direction=desc&per_page=1`) return activity;
    if (path.includes('/issues/comments/')) return structuredClone(comment);
    if (path.includes('/issues/72/comments')) return [structuredClone(comment)];
    return structuredClone(pull);
  }, async yt() { throw new Error('Standalone PR must not access tracker'); } };
  const event = { action: 'created', repository: { full_name: config.repository }, issue: { number: 72, pull_request: {} }, comment: structuredClone(comment) };
  return { api, pull, comment, event, runs, writes, revision, check, activity };
}

test('PR metadata updates after /reviewed do not invalidate the unchanged head', async () => {
  for (const updated of ['2026-10-09T12:00:01Z', '2026-10-09T12:30:00Z']) {
    const f = fixture();
    f.pull.updated_at = updated;
    assert.equal((await handleEvent(f.api, config, f.event)).status, 'reviewed');
    assert.equal(f.runs[0].head_sha, head);
  }
});

test('a force push back to a previously checked head cannot capture a delayed review', async () => {
  const f = fixture();
  f.activity[0] = { ...f.activity[0], activity_type: 'force_push', before: 'b'.repeat(40), timestamp: '2026-10-09T12:00:01Z' };
  assert.equal((await handleEvent(f.api, config, f.event)).status, 'pending');
  assert.deepEqual(f.writes.map(run => run.name), ['human-review']);
});

test('fork PRs require an explicit SHA even if a check lists the PR', async () => {
  const f = fixture();
  f.pull.head.repo.full_name = 'contributor/fork';
  assert.equal((await handleEvent(f.api, config, f.event)).status, 'pending');
  assert.match(f.runs[0].output.summary, /fork/i);
  f.comment.body = f.event.comment.body = `/reviewed ${head}`;
  assert.equal((await handleEvent(f.api, config, f.event)).status, 'reviewed');
  assert.deepEqual(f.writes.map(run => run.name), ['human-review']);
});

test('automatic capture tolerates only small commit clock skew and requires prior PR head evidence', async () => {
  const skew = fixture();
  skew.revision.commit.committer.date = '2026-10-09T12:00:02Z';
  await captureReviewBinding(skew.api, config, skew.pull, skew.event);
  assert.equal(skew.writes.length, 1);
  for (const mutate of [
    (f) => { f.revision.commit.committer.date = '2026-10-09T12:00:03Z'; },
    (f) => { f.revision.commit.committer.date = 'invalid'; },
    (f) => { f.revision.sha = 'b'.repeat(40); },
    (f) => { f.check.started_at = '2026-10-09T12:00:01Z'; },
    (f) => { f.check.pull_requests = []; },
    (f) => { f.check.pull_requests[0].number++; },
    (f) => { f.check.pull_requests[0].head.sha = 'b'.repeat(40); },
    (f) => { f.check.app.slug = 'other'; },
    (f) => { f.activity.length = 0; },
    (f) => { f.activity[0].timestamp = f.comment.created_at; },
    (f) => { f.activity[0].timestamp = 'invalid'; },
    (f) => { f.activity[0].after = 'b'.repeat(40); },
    (f) => { f.activity[0].ref = 'refs/heads/other'; },
    (f) => {
      f.comment.created_at = f.comment.updated_at = 'invalid';
      f.event.comment = structuredClone(f.comment);
    },
  ]) {
    const f = fixture();
    mutate(f);
    await captureReviewBinding(f.api, config, f.pull, f.event);
    assert.equal(f.writes.length, 0, String(mutate));
  }
});

test('bare review persists a verified head binding, is idempotent and survives a new process', async () => {
  const f = fixture();
  await captureReviewBinding(f.api, config, f.pull, f.event);
  await captureReviewBinding(f.api, config, f.pull, f.event);
  assert.equal(f.writes.length, 1);
  const decision = await readHumanDecision(f.api, config, f.pull, [f.comment]);
  assert.equal(decision.head_sha, head);
  assert.equal(decision.comment_id, 42);
  assert.ok(decision.recorded_at);
  assert.match(f.runs[0].output.title, new RegExp(head));
  assert.equal(f.comment.body, '/reviewed');
});

test('workflow accepts bare review but never binds it again after a push or event replay', async () => {
  const f = fixture();
  await handleEvent(f.api, config, f.event);
  assert.equal(f.runs.find((run) => run.name === 'human-review').conclusion, 'success');
  f.pull.head.sha = 'b'.repeat(40);
  f.pull.updated_at = '2026-10-09T12:01:00Z';
  // The new push contains an older commit. Replaying the original comment must still fail.
  f.revision.sha = f.check.head_sha = f.check.pull_requests[0].head.sha = f.pull.head.sha;
  f.check.started_at = f.pull.updated_at;
  await handleEvent(f.api, config, f.event);
  assert.equal(f.writes.filter((run) => run.name.startsWith('human-review-record-')).length, 1);
  assert.equal(f.runs.find((run) => run.name === 'human-review' && run.head_sha === f.pull.head.sha).conclusion, 'failure');
  f.comment.body = `/reviewed ${f.pull.head.sha}`;
  f.comment.created_at = f.comment.updated_at = '2026-10-09T12:02:00Z';
  await handleEvent(f.api, config, { repository: f.event.repository, pull_request: { number: 72 } });
  assert.equal(f.runs.find((run) => run.name === 'human-review' && run.head_sha === f.pull.head.sha).conclusion, 'success');
});

test('closed, edited, unauthorized, wrong-issue and non-created comments cannot create a binding', async () => {
  for (const mutate of [
    (f) => { f.pull.state = 'closed'; f.pull.merged = true; },
    (f) => { f.comment.updated_at = '2026-10-09T12:01:00Z'; },
    (f) => { f.comment.user.type = 'Bot'; },
    (f) => { f.comment.user.login = 'attacker'; },
    (f) => { f.comment.issue_url = 'https://api.github.com/repos/other/repo/issues/72'; },
    (f) => { f.event.action = 'edited'; },
    (f) => { f.event.action = 'deleted'; },
    (f) => { f.comment.body = `/reviewed ${head}`; f.event.comment.body = f.comment.body; },
  ]) {
    const f = fixture(); mutate(f);
    await captureReviewBinding(f.api, config, f.pull, f.event);
    assert.equal(f.writes.length, 0);
  }
});

test('a head change during capture prevents registration', async () => {
  const f = fixture();
  const original = f.api.gh;
  f.api.gh = (path, ...args) => path.endsWith('/pulls/72') ? Promise.resolve({ ...f.pull, head: { sha: 'b'.repeat(40) } }) : original(path, ...args);
  await captureReviewBinding(f.api, config, f.pull, f.event);
  assert.equal(f.writes.length, 0);
});

test('deletion, editing and bare revocation invalidate an existing automatic review', async () => {
  const f = fixture();
  await captureReviewBinding(f.api, config, f.pull, f.event);
  assert.equal(await readHumanDecision(f.api, config, f.pull, []), null);
  assert.equal(await readHumanDecision(f.api, config, f.pull, [{ ...f.comment, updated_at: '2026-10-09T12:01:00Z' }]), null);
  const revoke = { ...f.comment, id: 43, body: '/revoke-review', created_at: '2026-10-09T12:02:00Z', updated_at: '2026-10-09T12:02:00Z' };
  assert.equal(await readHumanDecision(f.api, config, f.pull, [f.comment, revoke]), null);
});

test('missing, forged, malformed or duplicate receipts never count as human approval', async () => {
  const f = fixture();
  assert.equal(activeHumanDecision([f.comment], head, config.humanReviewers), null);
  await captureReviewBinding(f.api, config, f.pull, f.event);
  const receipt = structuredClone(f.runs[0]);
  for (const change of [{ app: { slug: 'evil' } }, { head_sha: 'b'.repeat(40) }, { output: { summary: 'invalid' } }, { output: { summary: 'null' } }, { conclusion: 'failure' }, { external_id: 'wrong' }]) {
    f.runs.splice(0, f.runs.length, { ...receipt, ...change });
    assert.equal(await readHumanDecision(f.api, config, f.pull, [f.comment]), null);
  }
  f.runs.splice(0, f.runs.length, receipt, receipt);
  assert.equal(await readHumanDecision(f.api, config, f.pull, [f.comment]), null);
});

test('a binding requires a successful readback', async () => {
  const f = fixture();
  const original = f.api.gh;
  f.api.gh = (path, method, body) => method === 'POST' ? Promise.resolve({}) : original(path, method, body);
  await assert.rejects(captureReviewBinding(f.api, config, f.pull, f.event), /not verified/);
  f.api.gh = original;
  await captureReviewBinding(f.api, config, f.pull, f.event);
  assert.equal((await readReviewBindings(f.api, config, f.pull)).length, 1);
});

function decision(body = `/reviewed ${head}`) {
  return { id: 1, body, user: { type: 'User', login: 'chrystiamjr' }, author_association: 'OWNER', created_at: '2026-10-08T12:00:00Z', updated_at: '2026-10-08T12:00:00Z', html_url: 'https://github.com/example/review' };
}
test('human attestation excludes bots, unauthorized users, stale SHA and edited/revoked records', () => {
  assert.ok(activeHumanDecision([decision()], head, config.humanReviewers));
  assert.equal(activeHumanDecision([decision()], 'b'.repeat(40), config.humanReviewers), null);
  assert.equal(activeHumanDecision([{ ...decision(), user: { login: 'chrystiamjr', type: 'Bot' } }], head, config.humanReviewers), null);
  assert.equal(activeHumanDecision([{ ...decision(), user: { login: 'other', type: 'User' } }], head, config.humanReviewers), null);
  assert.equal(activeHumanDecision([{ ...decision(), updated_at: '2026-10-08T13:00:00Z' }], head, config.humanReviewers), null);
  const revoke = { ...decision(`/revoke-review ${head}`), id: 2, created_at: '2026-10-08T13:00:00Z', updated_at: '2026-10-08T13:00:00Z' };
  assert.equal(activeHumanDecision([decision(), revoke], head, config.humanReviewers), null);
  assert.equal(activeHumanDecision([], head, config.humanReviewers), null);
});

test('a temporarily unlisted receipt is read back before publishing the current human decision', async () => {
  const f = fixture();
  const gh = f.api.gh;
  let hideNextReceipt = true;
  f.api.gh = (path, method, body) => {
    if (hideNextReceipt && path.includes('filter=all') && f.runs.length) {
      hideNextReceipt = false;
      return Promise.resolve({check_runs: []});
    }
    return gh(path, method, body);
  };
  await handleEvent(f.api, config, f.event);
  assert.equal(f.writes.filter(row => row.name.startsWith('human-review-record-')).length, 1);
  assert.equal(f.runs.find(row => row.name === 'human-review').conclusion, 'success');
});

test('control-room records human review with the same head binding as main', async () => {
  const f = fixture();
  f.pull.base.ref = 'control-room';
  assert.equal((await handleEvent(f.api, config, f.event)).status, 'reviewed');
  assert.equal(f.runs[0].head_sha, head);
});

test('unrelated base branches cannot publish delivery checks', async () => {
  const f = fixture();
  f.pull.base.ref = 'other';
  assert.equal((await handleEvent(f.api, config, f.event)).status, 'not_applicable');
  assert.deepEqual(f.writes, []);
});
