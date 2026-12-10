import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const [baseTree, output] = process.argv.slice(2);
const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trim();
const tested = git('rev-parse', 'HEAD');
const base = git('rev-parse', 'HEAD^1');
const head = git('rev-parse', 'HEAD^2');
if (tested !== process.env.GITHUB_SHA || base !== process.env.CI_PR_BASE_SHA || head !== process.env.CI_PR_HEAD_SHA) {
  throw Error('Visual evidence must match the tested merge and its parents.');
}
const failures = 'gui/test/visual/failures';
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const candidates = join(output, 'candidates');
mkdirSync(candidates, {recursive: true});
const images = [];
for (const file of readdirSync(failures).sort()) {
  const match = /^([\w-]+)_(?:testImage|actual)\.png$/.exec(file);
  if (!match) continue;
  const name = match[1] + '.png';
  const actual = join(failures, file);
  const approved = join('gui/test/goldens', name);
  const baseActual = join(baseTree, failures, file);
  const hashActual = hash(actual);
  const baseImage = existsSync(baseActual) ? baseActual :
    (process.env.BASE_VISUAL_EXIT === '0' ? join(baseTree, approved) : null);
  const hashBase = baseImage && existsSync(baseImage) ? hash(baseImage) : null;
  copyFileSync(actual, join(candidates, name));
  images.push({file: name, candidate_sha256: hashActual, approved_sha256: existsSync(approved) ? hash(approved) : null,
    base_render_sha256: hashBase, matches_base_render: hashBase === null ? null : hashActual === hashBase});
}
const manifest = {pr_head_sha: head, tested_merge_sha: tested, base_sha: base, run_id: process.env.GITHUB_RUN_ID,
  attempt: process.env.GITHUB_RUN_ATTEMPT, runner: 'macos-15', os: execFileSync('sw_vers', ['-productVersion'], {encoding:'utf8'}).trim(),
  flutter: JSON.parse(readFileSync('.fvmrc')).flutter, base_visual_exit: Number(process.env.BASE_VISUAL_EXIT), images};
writeFileSync(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('Candidate images for human inspection:', images.length);
