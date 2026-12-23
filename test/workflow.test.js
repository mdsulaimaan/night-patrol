/**
 * Tests for crash-safe workflow resumption and rate-limit pacing.
 */

import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import pacer from '../src/tools/pace.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Pacer rate limit retry with growing waits and re-queue', async () => {
  let attempts = 0;
  
  try {
    await pacer.executeWithRateLimitRetry(async () => {
      attempts++;
      const err = new Error('Resource exhausted / rate limit exceeded');
      err.status = 429;
      throw err;
    }, { baseWaitSec: 0.001, maxRetries: 2 });
    assert.fail('Should have thrown re-queue error');
  } catch (err) {
    assert.strictEqual(err.requeue, true);
    assert.strictEqual(attempts, 3);
  }
});

test('Child process SIGKILL crash during tirion_fix and resume check', async () => {
  const tmpRunsDir = path.join(process.cwd(), 'runs', 'test-crash-' + Date.now());
  if (!fs.existsSync(tmpRunsDir)) fs.mkdirSync(tmpRunsDir, { recursive: true });

  const findingKey = 'test-crash-finding';
  const helperScript = path.join(tmpRunsDir, 'helper-runner.mjs');

  const scriptContent = `
import { patrolWorkflow, createPatrolRunner, readSavedCheckpoint } from ${JSON.stringify(path.resolve(__dirname, '../src/workflow.js'))};
import { tool } from '@future-agi/omega-core';

(async () => {
  const findingKey = ${JSON.stringify(findingKey)};
  const runsDir = ${JSON.stringify(tmpRunsDir)};

  let runPhase = process.env.RUN_PHASE || '1';

  const customTools = {
    prepare_branch: tool({
      name: 'prepare_branch',
      description: 'prep',
      inputSchema: { key: 'string' },
      execute: async () => {
        console.log('STEP:prepare_branch');
        return { branchName: 'patrol/test' };
      }
    }),
    tirion_fix: tool({
      name: 'tirion_fix',
      description: 'fix',
      inputSchema: {},
      execute: async () => {
        console.log('STEP:tirion_fix');
        if (runPhase === '1') {
          console.log('CRASH_TRIGGER');
          // Wait so the test process can detect STEP:tirion_fix and kill with SIGKILL
          await new Promise(r => setTimeout(r, 5000));
        }
        return { fixed: true };
      }
    }),
    check: tool({
      name: 'check',
      description: 'check',
      inputSchema: {},
      execute: async () => { console.log('STEP:check'); return { passed: true }; }
    }),
    commit_and_push: tool({
      name: 'commit_and_push',
      description: 'commit',
      inputSchema: {},
      execute: async () => { console.log('STEP:commit_and_push'); return { committed: true }; }
    }),
    open_pr: tool({
      name: 'open_pr',
      description: 'pr',
      inputSchema: {},
      execute: async () => { console.log('STEP:open_pr'); return { prNumber: 1 }; }
    }),
    wait_for_sonar: tool({
      name: 'wait_for_sonar',
      description: 'sonar',
      inputSchema: {},
      execute: async () => { console.log('STEP:wait_for_sonar'); return { sonarResult: 'closed' }; }
    }),
    record: tool({
      name: 'record',
      description: 'record',
      inputSchema: {},
      execute: async () => { console.log('STEP:record'); return { recorded: true }; }
    })
  };

  const dummyModel = {
    id: 'test-model',
    async chat() {
      console.log('STEP:triage');
      return { message: { role: 'assistant', content: JSON.stringify({ decision: 'fix', risk: 'low', why: 'ok' }) } };
    },
    async invoke() {
      console.log('STEP:triage');
      return { content: JSON.stringify({ decision: 'fix', risk: 'low', why: 'ok' }) };
    }
  };

  const runner = createPatrolRunner({ runsDir, key: findingKey, model: dummyModel, customTools });
  const workflow = patrolWorkflow('test-model');

  if (runPhase === '1') {
    await runner.run(workflow, { input: { key: findingKey, rule: 'S1', file: 'bad/a.py', line: 1, message: 'm' } });
  } else {
    const saved = readSavedCheckpoint(runsDir, findingKey);
    console.log('Resuming from checkpoint:', !!saved);
    const res = await runner.resume(workflow, { input: { key: findingKey, rule: 'S1', file: 'bad/a.py', line: 1, message: 'm' } }, { checkpoint: saved.checkpoint });
    console.log('Resume status:', res.status);
  }
})();
`;

  fs.writeFileSync(helperScript, scriptContent, 'utf8');

  // Run Phase 1, wait for STEP:tirion_fix and kill with SIGKILL
  const child1 = spawn(process.execPath, [helperScript], { env: { ...process.env, RUN_PHASE: '1' } });
  let stdout1 = '';
  await new Promise((resolve) => {
    child1.stdout.on('data', d => {
      const chunk = d.toString();
      stdout1 += chunk;
      if (stdout1.includes('STEP:tirion_fix')) {
        child1.kill('SIGKILL');
      }
    });
    child1.on('exit', resolve);
  });

  // Run Phase 2 (Resume)
  const child2 = spawn(process.execPath, [helperScript], { env: { ...process.env, RUN_PHASE: '2' } });
  let stdout2 = '';
  child2.stdout.on('data', d => stdout2 += d.toString());
  await new Promise(resolve => child2.on('exit', resolve));

  assert.ok(stdout1.includes('STEP:triage'), 'Run 1 should print STEP:triage');
  assert.ok(stdout1.includes('STEP:tirion_fix'), 'Run 1 should print STEP:tirion_fix');
  assert.ok(!stdout2.includes('STEP:prepare_branch'), 'Run 2 should not print STEP:prepare_branch');
  assert.ok(!stdout2.includes('STEP:triage'), 'Run 2 should not print STEP:triage');
  assert.ok(stdout2.includes('Resume status: succeeded'), 'Run 2 should print Resume status: succeeded');

  fs.rmSync(tmpRunsDir, { recursive: true, force: true });
});
