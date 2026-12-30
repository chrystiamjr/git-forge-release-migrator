import { readFileSync } from 'node:fs';
import { readPolicy } from './policy.mjs';

const read = name => JSON.parse(readFileSync(new URL('../../docs/engineering/acceptance/' + name, import.meta.url)));
export const retryTicketId = 'GFRM-26';
export function readContract() {
  const catalog = read('journeys.json');
  const contract = read(retryTicketId + '.json');
  return { catalog, contract, tier: validateContract(contract, catalog) };
}

export function validateContract(ticket, journeys) {
  const policy = readPolicy();
  const tier = journeys[ticket.journey]?.tier;
  if (!Number.isInteger(tier) || tier < 1 || Object.hasOwn(ticket, 'tier')) throw Error('Resolve the tier in the journey catalog.');
  const ids = ticket.scenarios.map(s => s.id);
  if (ids.length !== 2 || new Set(ids).size !== 2 || !ids.includes('happy-path') || !ids.includes('bad-path')) {
    throw Error('Expected the two distinct implemented retry scenarios.');
  }
  for (const scenario of ticket.scenarios) {
    if (!scenario.criterion || !scenario.precondition || !scenario.action || !scenario.expected ||
        scenario.expected_outcome !== (scenario.id === 'happy-path' ? 'success' : 'partial_failure') ||
        !Array.isArray(scenario.required_artifacts) || !policy.artifacts.every(path => scenario.required_artifacts.includes(path)) ||
        !scenario.required_artifacts.every(path => policy.artifacts.includes(path))) throw Error('Incomplete scenario: ' + scenario.id);
  }
  if (ticket.ticket !== policy.ticket || ticket.platform !== 'macos' || ticket.source !== policy.from ||
      ticket.destination !== policy.to) throw Error('Contract does not match the native driver.');
  return tier;
}

export function acceptanceStatus(report, head, run, paths, {contract, tier} = readContract()) {
  if (report?.schema_version !== 1 || report.ticket !== contract.ticket || report.journey !== contract.journey ||
      report.tier !== tier || report.head_sha !== head || report.dirty !== false ||
      String(report.ci_run_id) !== String(run.id) || String(report.ci_run_attempt) !== String(run.run_attempt) ||
      !Array.isArray(report.cases) || report.cases.length !== contract.scenarios.length) return 'pending';
  const statuses = contract.scenarios.map(s => {
    const result = report.cases.find(c => c.id === s.id);
    if (result?.status === 'failed') return 'failed';
    const dir = 'scenarios/' + s.id + '/';
    if (result?.status !== 'passed' || result.observed !== s.expected_outcome ||
        ![...s.required_artifacts, 'report.json'].every(file => paths.includes(dir + file))) return 'pending';
    return 'passed';
  });
  if (statuses.includes('failed')) return 'failed';
  return report.status === 'passed' && statuses.every(s => s === 'passed') && ['index.html', 'divergence.json', 'contract.json', 'journeys.json'].every(p => paths.includes(p)) ? 'passed' : 'pending';
}
