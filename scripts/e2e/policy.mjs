import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function readPolicy() {
  return JSON.parse(readFileSync(new URL('../../.github/desktop-e2e.json', import.meta.url)));
}
export function pilotApplies(files) {
  const policy = readPolicy();
  return files.some(file => policy.paths.some(path => path.endsWith('/') ? file.startsWith(path) : file === path));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const base = process.env.PR_BASE_SHA;
  if (!/^[0-9a-f]{40}$/.test(base || '')) throw new Error('Expected full PR base SHA');
  const paths = execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', base + '...HEAD']).toString().split('\0');
  console.log('applicable=' + pilotApplies(paths));
}
