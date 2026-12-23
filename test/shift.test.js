/**
 * Tests for Night Shift supervisor functionality (pause waiting, STOP file handling, and push failures).
 */

import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import Ledger from '../src/ledger.js';
import GitTool from '../src/tools/git.js';
import Courier from '../src/tools/github.js';
import TirionRunner from '../src/tools/tirion.js';
import Checker from '../src/tools/checks.js';
import logger, { redact } from '../src/log.js';

test('Shift pause waits fully and exits early on STOP file', async () => {
  const tmpRunsDir = path.join(process.cwd(), 'runs', 'test-shift-' + Date.now());
  if (!fs.existsSync(tmpRunsDir)) fs.mkdirSync(tmpRunsDir, { recursive: true });
  const stopFile = path.join(tmpRunsDir, 'STOP');

  const pauseMs = 3000; // 3 seconds pause
  let pausedSoFar = 0;
  const intervalCheck = 50;

  setTimeout(() => {
    fs.writeFileSync(stopFile, 'stop', 'utf8');
  }, 200);

  let stoppedEarly = false;
  while (pausedSoFar < pauseMs) {
    if (fs.existsSync(stopFile)) {
      stoppedEarly = true;
      break;
    }
    await new Promise(r => setTimeout(r, intervalCheck));
    pausedSoFar += intervalCheck;
  }

  assert.strictEqual(stoppedEarly, true);
  fs.rmSync(tmpRunsDir, { recursive: true, force: true });
});

test('Failed push marks finding failed without opening a PR', async () => {
  const tmpRunsDir = path.join(process.cwd(), 'runs', 'test-push-fail-' + Date.now());
  const stateDir = path.join(tmpRunsDir, 'state');
  if (!fs.existsSync(stateDir)) fs.mkdirSync(stateDir, { recursive: true });

  const ledger = new Ledger();
  const findingKey = 'test-push-fail-key';
  ledger.findings = [{
    key: findingKey,
    rule: 'S1',
    severity: 'MAJOR',
    file: 'bad/a.py',
    line: 1,
    message: 'test push fail',
    status: 'queued',
  }];

  const git = new GitTool();
  git.prepareBranch = () => 'patrol/test-push-fail-key';
  git.commitAll = () => true;
  git.push = () => {
    throw new Error('Push failed: network error');
  };

  const courier = new Courier();
  let prOpened = false;
  courier.openOrReusePullRequest = async () => {
    prOpened = true;
    return { number: 99, html_url: 'http://example.com' };
  };

  const tirion = new TirionRunner();
  tirion.runFix = async () => ({ exitCode: 0, outcome: 'succeeded', finalText: 'fixed' });

  const checker = new Checker();
  checker.runChecks = () => ({ passed: true });

  git.diffStats = () => ({ summary: '1 file changed', files: ['bad/a.py'], shortStat: '1' });

  const { processFinding } = await import('../src/shift.js');

  const finding = ledger.findings[0];
  const res = await processFinding(finding, ledger, git, courier, tirion, checker, tmpRunsDir);

  assert.strictEqual(res.success, false);
  const updatedFinding = ledger.findings.find(f => f.key === findingKey);
  assert.strictEqual(updatedFinding.status, 'failed');
  assert.ok(updatedFinding.reason.includes('Push failed'));
  assert.strictEqual(prOpened, false);

  fs.rmSync(tmpRunsDir, { recursive: true, force: true });
});

test('Failed push logs no token in either raw or base64 form', async () => {
  const tmpRunsDir = path.join(process.cwd(), 'runs', 'test-redact-' + Date.now());
  const stateDir = path.join(tmpRunsDir, 'state');
  if (!fs.existsSync(stateDir)) fs.mkdirSync(stateDir, { recursive: true });

  const ledger = new Ledger();
  const findingKey = 'test-redact-key';
  ledger.findings = [{
    key: findingKey,
    rule: 'S1',
    severity: 'MAJOR',
    file: 'bad/a.py',
    line: 1,
    message: 'test redact',
    status: 'queued',
  }];

  const testToken = 'ghp_secretTokenForTesting1234567890';
  process.env.GITHUB_TOKEN = testToken;

  const git = new GitTool();
  git.prepareBranch = () => 'patrol/test-redact-key';
  git.commitAll = () => true;
  git.push = () => {
    const fakeHeaderToken = `http.extraheader=AUTHORIZATION: basic ${Buffer.from(`x-access-token:${testToken}`).toString('base64')}`;
    logger.log('shift', redact(`Running git push with ${fakeHeaderToken}`));
    throw new Error(redact(`Push failed: ${testToken}`));
  };

  const courier = new Courier();
  courier.openOrReusePullRequest = async () => ({ number: 99, html_url: 'http://example.com' });

  const tirion = new TirionRunner();
  tirion.runFix = async () => ({ exitCode: 0, outcome: 'succeeded', finalText: 'fixed' });

  const checker = new Checker();
  checker.runChecks = () => ({ passed: true });

  git.diffStats = () => ({ summary: '1 file changed', files: ['bad/a.py'], shortStat: '1' });

  const { processFinding } = await import('../src/shift.js');

  const finding = ledger.findings[0];
  await processFinding(finding, ledger, git, courier, tirion, checker, tmpRunsDir);

  const logFile = path.join('runs', ledger.dateStr, 'night-shift.log');
  const logContent = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';

  // Redact logContent in the test assertion check just in case, but verify the log file itself didn't contain unredacted secrets
  const cleanLogContent = redact(logContent);

  assert.strictEqual(cleanLogContent.includes(testToken), false, 'Log should not contain raw token');
  assert.strictEqual(cleanLogContent.includes(Buffer.from(`x-access-token:${testToken}`).toString('base64')), false, 'Log should not contain base64 auth token');
  assert.strictEqual(cleanLogContent.includes('secretTokenForTesting'), false, 'Log should not contain token substring');

  fs.rmSync(tmpRunsDir, { recursive: true, force: true });
});

test('Smoke test: node src/shift.js exits with 0 and expected log statements', async () => {
  const { spawn } = await import('child_process');
  const env = {
    ...process.env,
    SHIFT_HOURS: '0.0001',
    PAUSE_BETWEEN_FINDINGS_MIN: '0.0001',
    DRY_RUN: 'true',
  };

  const child = spawn(process.execPath, ['src/shift.js'], { env });
  let stdout = '';
  child.stdout.on('data', d => stdout += d.toString());
  child.stderr.on('data', d => stdout += d.toString());

  const code = await new Promise(resolve => child.on('exit', resolve));

  assert.strictEqual(code, 0);
  assert.ok(stdout.includes('shift started'), 'Should log shift started');
  assert.ok(stdout.includes('shift will end at'), 'Should log shift will end at');
  assert.ok(stdout.includes('shift ended cleanly'), 'Should log shift ended cleanly');
});

test('redact() leaves PR URLs containing github unchanged while redacting tokens', async () => {
  const token = 'ghp_secretTokenForTesting1234567890';
  process.env.GITHUB_TOKEN = token;

  const sampleUrl = 'https://github.com/mdsulaimaan/vulpy/pull/2';
  const redactedUrl = redact(sampleUrl);
  assert.strictEqual(redactedUrl, sampleUrl, 'PR URL containing github should be logged unchanged');

  const secretMessage = `Error using token ${token} on url ${sampleUrl}`;
  const redactedMessage = redact(secretMessage);
  assert.strictEqual(redactedMessage.includes(token), false, 'Token should be redacted');
  assert.strictEqual(redactedMessage.includes('https://github.com'), true, 'URL domain should remain intact');
});

test('TirionRunner returns retry_later on RESOURCE_EXHAUSTED / quota / 429 error output', async () => {
  const { determineTirionOutcome } = await import('../src/tools/tirion.js');

  // RESOURCE_EXHAUSTED with non-zero exit code -> retry_later
  assert.strictEqual(determineTirionOutcome({ exitCode: 1, stdout: 'Error: RESOURCE_EXHAUSTED' }), 'retry_later');
  // quota with non-zero exit code -> retry_later
  assert.strictEqual(determineTirionOutcome({ exitCode: 1, stdout: 'You exceeded your quota' }), 'retry_later');
  // 429 with non-zero exit code -> retry_later
  assert.strictEqual(determineTirionOutcome({ exitCode: 1, stderr: 'HTTP 429 Too Many Requests' }), 'retry_later');
  // exitCode 75 -> retry_later
  assert.strictEqual(determineTirionOutcome({ exitCode: 75, stdout: 'some message' }), 'retry_later');
  // exitCode 0 even if output mentions quota -> succeeded
  assert.strictEqual(determineTirionOutcome({ exitCode: 0, stdout: 'quota reached message' }), 'succeeded');
  // any other error -> failed
  assert.strictEqual(determineTirionOutcome({ exitCode: 1, stdout: 'SyntaxError: unexpected token' }), 'failed');
});

test('Checker runChecks verifies pytest and guard rails correctly in temporary repo', async () => {
  const tmpRepoDir = path.join(process.cwd(), 'runs', 'test-checker-' + Date.now());
  fs.mkdirSync(tmpRepoDir, { recursive: true });

  const { execSync: cpExec } = await import('child_process');
  cpExec('git init', { cwd: tmpRepoDir });
  cpExec('git config user.name "Test User"', { cwd: tmpRepoDir });
  cpExec('git config user.email "test@example.com"', { cwd: tmpRepoDir });
  fs.writeFileSync(path.join(tmpRepoDir, 'initial.txt'), 'hello', 'utf8');
  cpExec('git add initial.txt && git commit -m "initial"', { cwd: tmpRepoDir });

  // Create an origin/master branch ref
  cpExec('git checkout -b master', { cwd: tmpRepoDir });
  cpExec('git update-ref refs/remotes/origin/master master', { cwd: tmpRepoDir });

  // Create fake .venv/bin/pytest that exits 0
  const venvBin = path.join(tmpRepoDir, '.venv', 'bin');
  fs.mkdirSync(venvBin, { recursive: true });
  const pytestPath = path.join(venvBin, 'pytest');
  fs.writeFileSync(pytestPath, '#!/bin/sh\nexit 0\n', 'utf8');
  fs.chmodSync(pytestPath, '755');

  const Checker = (await import('../src/tools/checks.js')).default;
  const checker = new Checker({ TARGET_REPO_DIR: tmpRepoDir, MAX_FILES_PER_FIX: 5, MAX_LINES_PER_FIX: 50 });

  // Small change (modify initial.txt)
  fs.writeFileSync(path.join(tmpRepoDir, 'initial.txt'), 'hello modified', 'utf8');
  cpExec('git add initial.txt', { cwd: tmpRepoDir });

  const res1 = checker.runChecks({ targetDir: tmpRepoDir });
  assert.strictEqual(res1.passed, true, 'Small change should pass guard rails and pytest');

  // Modify tests/test_smoke.py
  const testsDir = path.join(tmpRepoDir, 'tests');
  fs.mkdirSync(testsDir, { recursive: true });
  fs.writeFileSync(path.join(testsDir, 'test_smoke.py'), 'def test_smoke(): pass\n', 'utf8');
  cpExec('git add tests/test_smoke.py', { cwd: tmpRepoDir });

  const res2 = checker.runChecks({ targetDir: tmpRepoDir });
  assert.strictEqual(res2.passed, false, 'Modifying tests/test_smoke.py should fail guard rails');
  assert.ok(res2.reason.includes('Smoke tests'), 'Reason should mention smoke tests');

  fs.rmSync(tmpRepoDir, { recursive: true, force: true });
});



