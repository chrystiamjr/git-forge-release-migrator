import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const policy = JSON.parse(readFileSync(new URL('../../.github/desktop-e2e.json', import.meta.url)));
export function pilotApplies(files) {
  return files.some(file => policy.paths.some(path => path.endsWith('/') ? file.startsWith(path) : file === path));
}

export function pilotStatus(report, head, run, archivePaths) {
  if (report?.schema_version !== 1 || report.scenario !== policy.scenario || report.from !== policy.from ||
      report.to !== policy.to || report.dirty !== false || report.head_sha !== head ||
      String(report.ci_run_id) !== String(run.id) || String(report.ci_run_attempt) !== String(run.run_attempt)) return 'pending';
  if (report.status === 'failed') return 'failed';
  if (report.status !== 'passed' || !Array.isArray(report.artifacts) ||
      !policy.artifacts.every(path => report.artifacts.includes(path) && archivePaths.includes(path))) return 'pending';
  return 'passed';
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const base = process.env.PR_BASE_SHA;
  if (!/^[0-9a-f]{40}$/.test(base || '')) throw new Error('Expected full PR base SHA');
  const paths = execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', base + '...HEAD']).toString().split('\0');
  console.log('applicable=' + pilotApplies(paths));
}
