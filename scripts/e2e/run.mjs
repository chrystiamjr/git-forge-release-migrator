import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readPolicy } from './policy.mjs';
import { localForges } from './local-forges.mjs';

const policy = readPolicy();
const root = fileURLToPath(new URL('../../', import.meta.url));
const {values} = parseArgs({options: {
  from: {type: 'string', default: 'github'}, to: {type: 'string', default: 'gitlab'},
  'persistent-scenario': {type: 'boolean'},
  matrix: {type: 'boolean'}, 'keep-failure': {type: 'boolean'}, out: {type: 'string'},
}});
if (values.out) mkdirSync(resolve(values.out), {recursive: true});
const dir = mkdtempSync(join(values.out ? resolve(values.out) : tmpdir(), 'gfrm-e2e-'));
const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
const report = {schema_version: 1, scenario: policy.scenario, from: values.from, to: values.to,
  case_id: values['persistent-scenario'] ? 'bad-path' : 'happy-path', head_sha: git('rev-parse', 'HEAD'), dirty: Boolean(git('status', '--porcelain')), status: 'pending',
  wizard_start: 'pending', ci_run_id: process.env.GITHUB_RUN_ID || null,
  ci_run_attempt: process.env.GITHUB_RUN_ATTEMPT || null, artifacts: []};
const save = () => writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
save();
console.log('E2E evidence:', dir);
let fixture, child;
let forceStop;
const cancel = () => {
  if (!child?.pid || child.exitCode !== null || forceStop) return;
  // Flutter and its native test process share this process group.
  process.kill(-child.pid, 'SIGTERM');
  forceStop = setTimeout(() => {
    try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
  }, 5000).unref();
};
process.once('SIGINT', cancel);
process.once('SIGTERM', cancel);
try {
  if (process.platform !== 'darwin' || values.matrix || values.from !== policy.from || values.to !== policy.to) {
    throw new Error('Only the macOS GitHub to GitLab pilot is implemented.');
  }
  const sdk = JSON.parse(readFileSync(join(root, '.fvmrc'))).flutter;
  const flutter = existsSync(join(root, '.fvm/flutter_sdk/bin/flutter')) ? join(root, '.fvm/flutter_sdk/bin/flutter') : 'flutter';
  let tool = flutter, prefix = [];
  if (flutter === 'flutter' && !process.env.FLUTTER_ROOT) {
    try { execFileSync('fvm', ['--version'], {stdio: 'ignore'}); tool = 'fvm'; prefix = ['flutter']; } catch {}
  }
  const version = JSON.parse(execFileSync(tool, [...prefix, '--version', '--machine'], {cwd: root, encoding: 'utf8'}));
  if (version.frameworkVersion !== sdk) throw new Error('Expected Flutter ' + sdk + ', found ' + version.frameworkVersion);
  const persistent = Boolean(values['persistent-scenario']);
  fixture = await localForges(dir, {keepFailure: persistent || values['keep-failure'], expectPersistent: persistent});
  const xcconfig = join(dir, 'pilot.xcconfig');
  writeFileSync(xcconfig, 'MACOSX_DEPLOYMENT_TARGET = 12.0\n');
  const started = Date.now();
  const log = createWriteStream(join(dir, 'flutter.log'));
  const args = [...prefix, 'test', '--no-pub', '-d', 'macos', '--reporter', 'expanded',
    '--dart-define=GFRM_EXPECT_PERSISTENT=' + persistent, '--dart-define=GFRM_E2E_PORT=' + fixture.port, 'integration_test/retry_failed_tags_test.dart'];
  child = spawn(tool, args, {cwd: join(root, 'gui'), env: {...process.env, FLUTTER_SUPPRESS_ANALYTICS: 'true', COCOAPODS_DISABLE_STATS: 'true', XCODE_XCCONFIG_FILE: xcconfig},
    detached: true, stdio: ['ignore', 'pipe', 'pipe']});
  let builtAt;
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => {
    if (!builtAt && /✓ Built /.test(data.toString())) builtAt = Date.now();
    log.write(data);
    process.stdout.write(data);
  });
  const timer = setTimeout(cancel, 12 * 60 * 1000);
  let code;
  try {
    code = await new Promise((res, rej) => child.once('error', rej).once('close', res));
  } finally {
    clearTimeout(timer);
    clearTimeout(forceStop);
    await new Promise(resolve => log.end(resolve));
  }
  report.dirty ||= Boolean(git('status', '--porcelain')) || git('rev-parse', 'HEAD') !== report.head_sha;
  report.build_ms = builtAt ? builtAt - started : null;
  report.journey_ms = fixture.openedAt ? Date.now() - fixture.openedAt : null;
  report.driver_exit_code = code;
  report.status = fixture.openedAt ? 'failed' : 'pending';
  if (code !== 0 || fixture.state().stage !== 'verified') throw new Error('Native pilot did not complete. See flutter.log.');
  report.status = 'passed';
} catch (error) {
  report.reason = error.message;
  process.exitCode = 1;
} finally {
  await fixture?.close();
  for (const name of ['flutter.log', 'destination.json', ...['partial', 'resumed'].flatMap(stage =>
    ['window.png', 'migration-log.jsonl', 'failed-tags.txt', 'summary.json', 'destination.json'].map(file => stage + '/' + file))]) {
    if (existsSync(join(dir, name))) report.artifacts.push(name);
  }
  if (report.status === 'passed' && !report.dirty) {
    const artifacts = policy.artifacts.map(name => ({
      path: join(dir, name), sha256: createHash('sha256').update(readFileSync(join(dir, name))).digest('hex'),
    }));
    const native = {ticket: policy.ticket, head_sha: report.head_sha, kind: 'native', status: 'passed',
      scenario: report.scenario, wizard_start: report.wizard_start, artifacts};
    writeFileSync(join(dir, 'native.json'), JSON.stringify(native, null, 2) + '\n');
    report.artifacts.push('native.json');
  }
  save();
  console.log(report.status, report.reason || report.scenario, dir);
}
