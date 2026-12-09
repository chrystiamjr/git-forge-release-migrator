import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readContract } from './contract.mjs';

const { catalog, contract, tier } = readContract();
const root = fileURLToPath(new URL('../../', import.meta.url));
const {values} = parseArgs({options: {out: {type: 'string'}}});
const parent = resolve(values.out || tmpdir());
mkdirSync(parent, {recursive: true});
const directory = mkdtempSync(join(parent, contract.ticket + '-'));
const bundle = join(directory, 'evidence');
mkdirSync(bundle);
const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
const head = git('rev-parse', 'HEAD');
const dirty = () => Boolean(git('status', '--porcelain')) || git('rev-parse', 'HEAD') !== head;
const report = {schema_version: 1, ticket: contract.ticket, journey: contract.journey, tier, head_sha: head,
  dirty: dirty(), origin: process.env.GITHUB_ACTIONS === 'true' ? 'CI' : 'local',
  ci_run_id: process.env.GITHUB_RUN_ID || null, ci_run_attempt: process.env.GITHUB_RUN_ATTEMPT || null, cases: []};
const json = (name, data) => writeFileSync(join(bundle, name), JSON.stringify(data, null, 2) + '\n');
json('contract.json', contract);
json('journeys.json', catalog);
const divergences = [];
const nativeFiles = [];
function run(scenario) {
  const path = join(directory, 'raw', scenario.id);
  const args = ['scripts/e2e/run.mjs', '--out', path];
  if (scenario.id === 'bad-path') args.push('--persistent-scenario');
  const child = spawnSync(process.execPath, args, {cwd: root, stdio: 'inherit'});
  const entries = existsSync(path) ? readdirSync(path) : [];
  const files = entries.length === 1 ? join(path, entries[0]) : null;
  const raw = files && existsSync(join(files, 'report.json')) ? JSON.parse(readFileSync(join(files, 'report.json'))) : {};
  const result = {id: scenario.id, status: 'pending', observed: null, driver_exit_code: child.status,
    build_ms: raw.build_ms ?? null, journey_ms: raw.journey_ms ?? null};
  const prefix = 'scenarios/' + scenario.id + '/';
  const collected = [];
  mkdirSync(join(bundle, prefix), {recursive: true});
  for (const name of scenario.required_artifacts) {
    if (!files || !existsSync(join(files, name))) continue;
    const dest = join(bundle, prefix, name);
    mkdirSync(dirname(dest), {recursive: true});
    copyFileSync(join(files, name), dest);
    collected.push(name);
    nativeFiles.push(dest);
  }
  if (collected.includes('resumed/summary.json')) {
    const summary = JSON.parse(readFileSync(join(files, 'resumed/summary.json')));
    result.observed = summary.failed_tags.length ? 'partial_failure' : 'success';
  }
  const bound = raw.head_sha === head && raw.case_id === scenario.id && raw.dirty === false &&
    raw.ci_run_id === report.ci_run_id && raw.ci_run_attempt === report.ci_run_attempt;
  if (bound && collected.length === scenario.required_artifacts.length) {
    if (child.status === 0 && raw.status === 'passed' && result.observed === scenario.expected_outcome) result.status = 'passed';
    else if (raw.status === 'failed' || result.observed !== scenario.expected_outcome) result.status = 'failed';
  }
  if (raw.dirty) report.dirty = true;
  // Publish the execution metadata and allowlisted proof only. Keep build logs and host paths local.
  json(prefix + 'report.json', {head_sha: raw.head_sha ?? null, dirty: raw.dirty ?? null, raw_status: raw.status ?? 'pending',
    ...result, collected, expected: scenario.expected_outcome, wizard_start: 'controller'});
  nativeFiles.push(join(bundle, prefix, 'report.json'));
  if (result.status !== 'passed') divergences.push({case: scenario.id, expected: scenario.expected,
    observed: result.observed ?? 'No final result collected', impact: result.status, evidence: prefix + 'report.json'});
  return result;
}

for (const scenario of contract.scenarios) report.cases.push(run(scenario));
report.dirty ||= dirty();
if (report.dirty) {
  for (const item of report.cases) item.status = 'pending';
  divergences.push({case: 'all', expected: 'Clean tested revision', observed: 'Uncommitted source', impact: 'pending', evidence: 'acceptance.json'});
}
const passed = report.cases.filter(item => item.status === 'passed').length;
report.score = {passed, applicable: contract.scenarios.length, percent: Math.round(100 * passed / contract.scenarios.length)};
report.status = passed === report.score.applicable ? 'passed' : report.cases.some(c => c.status === 'failed') ? 'failed' : 'pending';
divergences.push({case: 'all', expected: 'Start the initial migration in the wizard.', observed: 'Start Migration is disabled on this revision. The driver passes the reviewed request to the production controller. Retry Failed Tags is clicked in Results.', impact: 'Initial wizard start remains outside the verified retry criteria.', evidence: 'contract.json'});
json('divergence.json', divergences);
json('acceptance.json', report);
const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const link = (file, label) => '<a href="' + escape(file) + '">' + escape(label) + '</a>';
const sections = contract.scenarios.map((s, i) => {
  const r = report.cases[i], prefix = 'scenarios/' + s.id + '/';
  const stages = ['partial','resumed'].map((stage, ix) => {
    const folder = prefix + stage + '/';
    const links = s.required_artifacts.filter(f => f.startsWith(stage + '/') && existsSync(join(bundle, prefix, f)));
    return '<figure><figcaption>' + (ix ? 'After clicking retry' : 'Before clicking retry') + '</figcaption>' +
      (links.includes(stage + '/window.png') ? '<a href="' + folder + 'window.png"><img alt="Results window" src="' + folder + 'window.png"></a>' : '<p>Capture pending</p>') +
      links.map(f => link(prefix + f, f.split('/').pop())).join(' · ') + '</figure>';
  }).join('');
  return '<section><h2>' + s.id + ' · ' + r.status + '</h2><p><b>Expected</b> ' + escape(s.expected) +
    '</p><p><b>Observed</b> ' + escape(r.observed ?? 'pending') + ' · driver exit ' + escape(r.driver_exit_code) +
    '</p><p>' + link(prefix + 'report.json','Execution') + (existsSync(join(bundle, prefix, 'destination.json')) ? ' · ' + link(prefix+'destination.json','Destination writes') : '') +
    '</p><div class="grid">' + stages + '</div></section>';
});
writeFileSync(join(bundle, 'index.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>GFRM-26 retry acceptance</title><style>body{margin:auto;max-width:1120px;padding:24px;background:#f1f5f6;color:#17333a;font:16px/1.5 system-ui}section,header{background:white;padding:24px;margin-bottom:16px;border-radius:12px}a{color:#076762}img{width:100%}figure{margin:0;overflow-wrap:anywhere}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));gap:20px}code{overflow-wrap:anywhere}</style><header><h1>GFRM-26 · Retry Failed Tags</h1><p>GitHub → GitLab · macOS · ' +
  report.origin + ' · Tier ' + tier + ' · <code>' + head + '</code></p><h2>' + passed + '/' + report.score.applicable + ' approved (' + report.score.percent + '%)</h2>' +
  [link('acceptance.json','Results'),link('contract.json','Contract'),link('journeys.json','Journey catalog')].join(' · ') +
  '</header>' + sections.join('') + '<section><h2>Coverage limits and divergences</h2>' +
  divergences.map(d => '<p><b>' + escape(d.case) + '</b> · ' + escape(d.expected) + ' ' + escape(d.observed) + ' ' + escape(d.impact) + ' ' + link(d.evidence,'Evidence') + '</p>').join('') + link('divergence.json','Divergence records') + '</section></html>');
const zip = join(directory, contract.ticket + '-' + head + '.zip');
execFileSync('zip', ['-qr', zip, '.'], {cwd: bundle});
if (report.status === 'passed') {
  writeFileSync(join(directory, 'native.json'), JSON.stringify({ticket: contract.ticket, head_sha: head, kind: 'native', status: 'passed',
    artifacts: [...nativeFiles, ...['acceptance.json', 'index.html', 'divergence.json', 'contract.json', 'journeys.json'].map(p => join(bundle, p)), zip].map(path => ({path, sha256: createHash('sha256').update(readFileSync(path)).digest('hex')}))}, null, 2));
}
console.log(report.status, passed + '/' + report.score.applicable, zip);
process.exitCode = report.status === 'passed' ? 0 : 1;
