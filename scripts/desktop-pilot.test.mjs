import assert from 'node:assert/strict';
import test from 'node:test';
import { pilotApplies, pilotStatus, policy } from './e2e/policy.mjs';

test('pilot selection includes runtime and tooling, waives unrelated changes', () => {
  assert(pilotApplies(['gui/lib/main.dart']));
  assert(pilotApplies(['scripts/e2e/local-forges.mjs']));
  assert(pilotApplies(['dart_cli/lib/src/providers/gitlab.dart']));
  assert(!pilotApplies(['website/docs/intro.md']));
});

test('bot accepts only current clean evidence with all required archive entries', () => {
  const run = {id: 25, run_attempt: 2};
  const head = 'a'.repeat(40);
  const report = {schema_version: 1, from: 'github', to: 'gitlab', scenario: policy.scenario, head_sha: head,
    dirty: false, ci_run_id: '25', ci_run_attempt: '2', status: 'passed', artifacts: policy.artifacts};
  assert.equal(pilotStatus(report, head, run, policy.artifacts), 'passed');
  for (const override of [{head_sha: 'b'.repeat(40)}, {dirty: true}, {ci_run_attempt: 1}, {ci_run_id: 24},
    {artifacts: []}, {status: 'pending'}, {scenario: 'unrelated'}, {from: 'gitlab'}]) {
    assert.equal(pilotStatus({...report, ...override}, head, run, policy.artifacts), 'pending');
  }
  assert.equal(pilotStatus(report, head, run, policy.artifacts.slice(1)), 'pending');
  assert.equal(pilotStatus({...report, status: 'failed'}, head, run, []), 'failed');
});
