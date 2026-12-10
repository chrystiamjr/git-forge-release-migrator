import assert from 'node:assert/strict';
import test from 'node:test';
import { pilotApplies } from './e2e/policy.mjs';

import { acceptanceStatus, readContract, validateContract } from './e2e/contract.mjs';

test('pilot selection includes runtime and tooling, waives unrelated changes', () => {
  assert(pilotApplies(['gui/lib/main.dart']));
  assert(pilotApplies(['scripts/e2e/local-forges.mjs']));
  assert(pilotApplies(['dart_cli/lib/src/providers/gitlab.dart']));
  assert(!pilotApplies(['website/docs/intro.md']));
});

test('bot accepts only current clean evidence with all required archive entries', () => {
  const {contract, tier, catalog} = readContract();
  const run = {id: 25, run_attempt: 2};
  const head = 'a'.repeat(40);
  const cases = contract.scenarios.map(s => ({id: s.id, status: 'passed', observed: s.expected_outcome}));
  const report = {schema_version: 1, ticket: contract.ticket, journey: contract.journey, tier, head_sha: head,
    dirty: false, ci_run_id: '25', ci_run_attempt: '2', status: 'passed', cases};
  const paths = ['index.html', 'divergence.json', 'contract.json', 'journeys.json', ...contract.scenarios.flatMap(s =>
    ['report.json', ...s.required_artifacts].map(file => 'scenarios/' + s.id + '/' + file))];
  assert.equal(acceptanceStatus(report, head, run, paths), 'passed');
  for (const patch of [{head_sha: 'b'.repeat(40)}, {dirty: true}, {ci_run_attempt: 1}, {ci_run_id: 24},
    {cases: [cases[0], cases[0]]}, {tier: tier + 1}, {cases: [{...cases[0], observed: 'partial_failure'}, cases[1]]}]) {
    assert.equal(acceptanceStatus({...report, ...patch}, head, run, paths), 'pending');
  }
  assert.equal(acceptanceStatus(report, head, run, paths.filter(p => p !== 'scenarios/bad-path/resumed/window.png')), 'pending');
  assert.equal(acceptanceStatus({...report, cases: [cases[0], {...cases[1], status: 'failed'}]}, head, run, paths), 'failed');
  assert.throws(() => validateContract({...contract, tier}, catalog));
  assert.throws(() => validateContract(contract, {}));
});
