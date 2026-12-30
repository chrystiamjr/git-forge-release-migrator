import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyChanges, coverageResult, evaluateEvidence, inspectSecrets, readCoverage, redactLog } from './ticket-validation.mjs';
import { parseOptions } from './run-ticket-checks.mjs';
import { requiredChecks } from './review-checklist.mjs';

test('website validation and review include toolchain updates but skip tests for docs-only changes', () => {
  for (const path of ['.nvmrc', 'package.json', 'yarn.lock', 'website/package.json', 'website/tsconfig.json',
    'website/vitest.config.mts', 'website/src/theme/Root.tsx', 'website/test/setup.ts']) {
    const scope = classifyChanges([path]);
    assert.ok(scope.docs && scope.websiteTests, path);
    assert.ok(requiredChecks([path]).some(check => check.id === 'website-tests'), path);
  }
  const docs = classifyChanges(['website/docs/intro.md']);
  assert.ok(docs.docs && !docs.websiteTests);
});

test('scope includes shared runtime consumers and native/live boundaries', () => {
  assert.equal(classifyChanges(['dart_cli/lib/src/application/run_service.dart']).gui, true);
  assert.equal(classifyChanges(['gui/lib/src/features/progress/presentation/page.dart']).visual, true);
  assert.equal(classifyChanges(['gui/windows/runner/main.cpp']).native, true);
  assert.equal(classifyChanges(['dart_cli/lib/src/providers/bitbucket.dart']).live, true);
  assert.equal(classifyChanges(['docs/engineering/testing-playbook.md']).live, false);
});

test('coverage excludes generated/dependency scope and handles zero hits', () => {
  const lcov = 'SF:lib/src/page.dart\nDA:1,1\nDA:2,0\nend_of_record\nSF:lib/src/page.g.dart\nDA:1,0\nend_of_record\nSF:test/fake.dart\nDA:1,1\nend_of_record';
  assert.deepEqual(readCoverage(lcov), { covered: 1, lines: 2, percent: 50 });
  assert.throws(() => readCoverage('SF:lib/x.dart\nend_of_record'));
  assert.equal(coverageResult({ percent: 79 }, null, false).status, 'failed');
  assert.equal(coverageResult({ percent: 90 }, null, true).status, 'pending');
  assert.equal(coverageResult({ percent: 90 }, { percent: 95 }, true).status, 'failed');
  assert.equal(coverageResult({ percent: 95 }, { percent: 95 }, true).status, 'passed');
});

test('secret diagnostics and logs never contain matched token', () => {
  const token = 'ghp_' + 'a'.repeat(30);
  const findings = inspectSecrets([{ filename: 'config.txt', patch: `@@ -0,0 +1 @@\n+${token}` }]);
  assert.equal(findings.length, 1);
  assert.ok(!JSON.stringify(findings).includes(token));
  assert.equal(redactLog(`Bearer ${token}`), 'Bearer [REDACTED]');
  assert.equal(redactLog('secretvalue', { YOUTRACK_TOKEN: 'secretvalue' }), '[REDACTED]');
});

test('real evidence requires same ticket/head, artifacts and successful scenario', () => {
  const context = { ticket: 'GFRM-23', head: 'a'.repeat(40), kind: 'native' };
  assert.equal(evaluateEvidence(null, context).status, 'pending');
  const evidence = { ticket: context.ticket, head_sha: context.head, kind: context.kind, status: 'passed', artifacts: [{ path: 'proof', sha256: 'hash' }] };
  assert.equal(evaluateEvidence(evidence, context).status, 'passed');
  assert.equal(evaluateEvidence({ ...evidence, head_sha: 'stale' }, context).status, 'pending');
});

test('CI core delegates native/live evidence instead of leaving it pending', () => {
  const result = evaluateEvidence(null, { ticket: 'LOCAL-ci-validation', head: 'abc', kind: 'live', ciCore: true });
  assert.equal(result.status, 'delegated');
  assert.match(result.reason, /not final delivery verification/);
  assert.equal(evaluateEvidence(null, { ticket: 'GFRM-1', head: 'abc', kind: 'live' }).status, 'pending');
});

test('options reject unknown flags and omitted ticket/base', () => {
  assert.throws(() => parseOptions(['--ticket', 'GFRM-23']));
  assert.throws(() => parseOptions(['--base', 'main', '--ticket', 'other']));
  assert.equal(parseOptions(['--base', 'main', '--ticket', 'ENG-123']).ticket, 'ENG-123');
  assert.throws(() => parseOptions(['--skip-tests']));
  assert.equal(parseOptions(['--baseline-only']).baselineOnly, true);
});

import sdkRunner from './run-dart.js';
test('SDK invocation strips inherited Git context without mutating process environment', () => {
  const previous = process.env.GIT_DIR;
  process.env.GIT_DIR = '/an/unrelated/worktree/git-dir';
  try {
    const environment = sdkRunner.sdkEnvironment();
    assert.equal(environment.GIT_DIR, undefined);
    assert.equal(process.env.GIT_DIR, '/an/unrelated/worktree/git-dir');
    assert.equal(environment.PATH, process.env.PATH);
  } finally {
    if (previous === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = previous;
  }
});

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
test('runner executes through symlink paths and invalid CLI returns nonzero', () => {
  const directory = mkdtempSync(join(tmpdir(), 'gfrm-runner-test-'));
  try {
    const link = join(directory, 'checks.mjs');
    symlinkSync(fileURLToPath(new URL('./run-ticket-checks.mjs', import.meta.url)), link);
    const result = spawnSync(process.execPath, [link, '--skip-tests'], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Ticket validation failed/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('ticket-validation reports every unsuccessful required job and ignores optional desktop results', () => {
  const workflow = readFileSync(new URL('../.github/workflows/quality-checks.yml', import.meta.url), 'utf8');
  const job = workflow.replaceAll('\r\n', '\n').split('\n  ticket-validation:')[1];
  const script = job?.match(/\n        run: \|\n((?:          .*\n|\n)+)/)?.[1];
  assert.ok(script, 'Expected an inline ticket-validation script');
  for (const [BASE, CORE_RESULT, VISUAL_RESULT, DESKTOP_RESULT, errors] of [
    ['control-room', 'success', 'success', 'failure', []],
    ['control-room', 'failure', 'success', 'success', ['test: failure']],
    ['control-room', 'success', 'skipped', 'cancelled', ['gui-visual: skipped']],
    ['main', 'success', 'success', 'success', []],
    ['main', 'success', 'success', 'skipped', ['desktop-pilot: skipped']],
    ['main', 'skipped', 'failure', 'cancelled', ['test: skipped', 'gui-visual: failure', 'desktop-pilot: cancelled']],
  ]) {
    const result = spawnSync('bash', ['-eo', 'pipefail', '-c', script], {
      encoding: 'utf8', env: { ...process.env, BASE, CORE_RESULT, VISUAL_RESULT, DESKTOP_RESULT },
    });
    assert.ifError(result.error);
    assert.equal(result.status, errors.length ? 1 : 0, result.stderr);
    assert.deepEqual(result.stdout.trim().split('\n').filter(Boolean), errors.map(error => '::error::' + error));
  }
});
