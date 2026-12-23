/**
 * Crash demo script demonstrating Omega workflow step checkpointing and crash resumption.
 */

import { patrolWorkflow, createPatrolRunner, readSavedCheckpoint } from '../src/workflow.js';
import { tool } from '@future-agi/omega-core';
import fs from 'fs';
import path from 'path';

async function runDemo() {
  const runsDir = path.join('runs', 'crash-demo');
  const findingKey = 'demo-finding-1';

  const saved = readSavedCheckpoint(runsDir, findingKey);
  if (!saved || !saved.checkpoint) {
    console.log('no checkpoint, starting from the first step');
  } else {
    const finishedSteps = saved.checkpoint.completedNodeIds ? saved.checkpoint.completedNodeIds.join(', ') : 'unknown';
    console.log(`checkpoint found, finished before the crash: ${finishedSteps}`);
  }

  const customTools = {
    prepare_branch: tool({
      name: 'prepare_branch',
      description: 'prep',
      inputSchema: { key: 'string' },
      execute: async () => {
        console.log('step: prepare_branch');
        return { branchName: 'patrol/demo' };
      }
    }),
    tirion_fix: tool({
      name: 'tirion_fix',
      description: 'fix',
      inputSchema: {},
      execute: async () => {
        console.log('step: tirion_fix');
        const pid = process.pid;
        console.log(`kill -9 ${pid}`);
        console.log('waiting 15 seconds, kill me now');
        await new Promise(r => setTimeout(r, 15000));
        return { fixed: true };
      }
    }),
    check: tool({
      name: 'check',
      description: 'check',
      inputSchema: {},
      execute: async () => {
        console.log('step: check');
        return { passed: true };
      }
    }),
    commit_and_push: tool({
      name: 'commit_and_push',
      description: 'commit',
      inputSchema: {},
      execute: async () => {
        console.log('step: commit_and_push');
        return { committed: true };
      }
    }),
    open_pr: tool({
      name: 'open_pr',
      description: 'pr',
      inputSchema: {},
      execute: async () => {
        console.log('step: open_pr');
        return { prNumber: 1 };
      }
    }),
    wait_for_sonar: tool({
      name: 'wait_for_sonar',
      description: 'sonar',
      inputSchema: {},
      execute: async () => {
        console.log('step: wait_for_sonar');
        return { sonarResult: 'closed' };
      }
    }),
    record: tool({
      name: 'record',
      description: 'record',
      inputSchema: {},
      execute: async () => {
        console.log('step: record');
        return { recorded: true };
      }
    })
  };

  const dummyModel = {
    id: 'demo-model',
    supports: ['text'],
    async generate() {
      console.log('step: triage');
      return { content: JSON.stringify({ decision: 'fix', risk: 'low', why: 'ok' }) };
    },
    async chat() {
      console.log('step: triage');
      return { message: { role: 'assistant', content: JSON.stringify({ decision: 'fix', risk: 'low', why: 'ok' }) } };
    },
    async invoke() {
      console.log('step: triage');
      return { content: JSON.stringify({ decision: 'fix', risk: 'low', why: 'ok' }) };
    }
  };

  const runner = createPatrolRunner({ runsDir, key: findingKey, model: dummyModel, customTools });
  const workflow = patrolWorkflow('demo-model');

  const input = { key: findingKey, rule: 'S1', file: 'bad/a.py', line: 1, message: 'demo' };
  let result;
  if (!saved || !saved.checkpoint) {
    result = await runner.run(workflow, { input });
  } else {
    result = await runner.resume(workflow, { input }, { checkpoint: saved.checkpoint });
  }

  if (result.status === 'succeeded') {
    console.log('workflow succeeded');
    if (fs.existsSync(runsDir)) {
      fs.rmSync(runsDir, { recursive: true, force: true });
    }
  } else {
    console.log(`workflow ended with status: ${result.status}`);
  }
}

await runDemo();
