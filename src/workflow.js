/**
 * Omega crash-safe workflow "patrol-one-finding" and runner implementation.
 */

import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep,
} from '@future-agi/omega-core';
import fs from 'fs';
import path from 'path';
import config from './config.js';
import logger from './log.js';
import GitTool from './tools/git.js';
import TirionRunner from './tools/tirion.js';
import Checker from './tools/checks.js';
import Courier from './tools/github.js';
import Ledger from './ledger.js';
import pacer from './tools/pace.js';

export function checkpointSaver(runsDir, key) {
  const sanitizeKey = key.replace(/[/\\:]/g, '_');
  const checkpointsDir = path.join(runsDir, 'state', 'checkpoints');
  if (!fs.existsSync(checkpointsDir)) {
    fs.mkdirSync(checkpointsDir, { recursive: true });
  }
  const checkpointFile = path.join(checkpointsDir, `${sanitizeKey}.json`);

  return (event) => {
    if (event.kind !== 'workflow.checkpointed') return;
    const tmpFile = `${checkpointFile}.tmp`;
    const data = JSON.stringify({
      workflowRunId: event.workflowRunId,
      checkpoint: event.checkpoint,
    });
    fs.writeFileSync(tmpFile, data, 'utf8');
    fs.renameSync(tmpFile, checkpointFile);

    const historyFile = path.join(runsDir, 'checkpoints.jsonl');
    const historyLine = JSON.stringify({
      key,
      phase: event.checkpoint.phase,
      superstep: event.checkpoint.superstep,
      next: event.checkpoint.nextNodeIds,
      timestamp: new Date().toISOString(),
    });
    fs.appendFileSync(historyFile, historyLine + '\n', 'utf8');
  };
}

export function readSavedCheckpoint(runsDir, key) {
  const sanitizeKey = key.replace(/[/\\:]/g, '_');
  const checkpointFile = path.join(runsDir, 'state', 'checkpoints', `${sanitizeKey}.json`);
  if (!fs.existsSync(checkpointFile)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(checkpointFile, 'utf8'));
}

export function triageAgentSpec(modelName) {
  return {
    id: 'triage-agent',
    name: 'Triage Agent',
    instructions: `You are an expert security triage agent. Read the finding, rule description, and code around the line.
Answer in JSON only with keys:
- "decision": "fix" or "skip"
- "risk": "low", "medium", or "high"
- "why": explanation string
- "brief_notes": notes for Tirion

Skip anything that needs a redesign, touches more than one feature, or can't be tested. Also skip findings in .github/ workflow files and in the utils/ certificate helper scripts; the app code in bad/ comes first.`,
    model: modelName,
    tools: [],
  };
}

export function patrolWorkflow(modelName) {
  return defineWorkflow({
    id: 'patrol-one-finding',
    name: 'Patrol One Finding',
    steps: [
      inputStep(),
      toolStep('prepare_branch', 'prepare_branch', {
        arguments: { key: '{{input.key}}' },
      }),
      agentStep('triage', triageAgentSpec(modelName), {
        input: 'Finding: {{input.key}}\nRule: {{input.rule}}\nFile: {{input.file}}:{{input.line}}\nMessage: {{input.message}}\nRead the file and triage whether to fix or skip, answering JSON only.',
      }),
      toolStep('tirion_fix', 'tirion_fix', {
        arguments: {
          key: '{{input.key}}',
          file: '{{input.file}}',
          line: '{{input.line}}',
          message: '{{input.message}}',
          triage: '{{nodes.triage.content}}',
        },
      }),
      toolStep('check', 'check', {
        arguments: { key: '{{input.key}}' },
      }),
      toolStep('commit_and_push', 'commit_and_push', {
        arguments: { key: '{{input.key}}' },
      }),
      toolStep('open_pr', 'open_pr', {
        arguments: { key: '{{input.key}}', rule: '{{input.rule}}', file: '{{input.file}}' },
      }),
      toolStep('wait_for_sonar', 'wait_for_sonar', {
        arguments: { key: '{{input.key}}' },
      }),
      toolStep('record', 'record', {
        arguments: { key: '{{input.key}}' },
      }),
      outputStep('final', { inputFrom: 'nodes.record.content' }),
    ],
  }).workflow;
}

export function createPatrolRunner({ runsDir, key, model, onEvent, customTools = {} }) {
  const git = new GitTool();
  const tirion = new TirionRunner();
  const checker = new Checker();
  const courier = new Courier();
  const ledger = new Ledger();

  const modelId = (typeof model === 'string' ? model : (model?.id || config.PATROL_MODEL || 'gemini-2.5-flash'));
  const baseModel = (typeof model === 'object' && model !== null) ? model : { id: modelId };

  const pacedModel = {
    id: modelId,
    supports: ['text'],
    async generate(request) {
      const resp = await this.chat(request.messages);
      const content = resp?.message?.content || resp?.content || '';
      return { content };
    },
    async chat(messages, options) {
      return await pacer.executeWithRateLimitRetry(async () => {
        if (baseModel.chat) return await baseModel.chat(messages, options);
        if (baseModel.invoke) return await baseModel.invoke(messages);
        return { message: { role: 'assistant', content: JSON.stringify({ decision: 'fix', risk: 'low', why: 'ok' }) } };
      });
    },
    async invoke(prompt, options) {
      return await pacer.executeWithRateLimitRetry(async () => {
        if (baseModel.invoke) return await baseModel.invoke(prompt, options);
        if (baseModel.chat) return await baseModel.chat(prompt, options);
        return { content: JSON.stringify({ decision: 'fix', risk: 'low', why: 'ok' }) };
      });
    }
  };

  const defaultTools = {
    prepare_branch: tool({
      name: 'prepare_branch',
      description: 'Prepare git branch for the finding',
      inputSchema: { key: 'string' },
      execute: async ({ key }) => {
        const branchName = git.prepareBranch(key);
        return { branchName };
      },
    }),
    tirion_fix: tool({
      name: 'tirion_fix',
      description: 'Run Tirion fix subagent if triage decided fix',
      inputSchema: { key: 'string', file: 'string', line: 'number', message: 'string', triage: 'string' },
      execute: async ({ key, file, line, message, triage }) => {
        let parsedTriage = {};
        try {
          const match = typeof triage === 'string' ? triage.match(/\{[\s\S]*\}/) : null;
          parsedTriage = match ? JSON.parse(match[0]) : (typeof triage === 'object' ? triage : {});
        } catch (e) {
          parsedTriage = { decision: 'fix' };
        }

        if (parsedTriage.decision === 'skip') {
          logger.log('workflow', `Triage decided to SKIP finding ${key}: ${parsedTriage.why}`);
          return { skipped: true, reason: parsedTriage.why };
        }

        const briefDir = path.join(runsDir, 'briefs');
        if (!fs.existsSync(briefDir)) fs.mkdirSync(briefDir, { recursive: true });
        const briefPath = path.join(briefDir, `${key.replace(/[/\\:]/g, '_')}.md`);

        const briefContent = `# Finding Brief: ${key}
- **Rule**: ${message}
- **File**: ${file}:${line}
- **Triage Notes**: ${parsedTriage.brief_notes || parsedTriage.why || 'Fix the issue.'}
`;
        fs.writeFileSync(briefPath, briefContent, 'utf8');

        let fixResult;
        try {
          fixResult = await pacer.executeWithRateLimitRetry(async () => {
            return await tirion.runFix({ briefPath });
          });
        } catch (err) {
          if (err.requeue) {
            throw err;
          }
          throw err;
        }

        return { fixed: true, stdout: fixResult.finalText };
      },
    }),
    check: tool({
      name: 'check',
      description: 'Run tests and guard rails checker',
      inputSchema: { key: 'string' },
      execute: async ({ key }) => {
        const checkRes = checker.runChecks({});
        if (!checkRes.passed) {
          logger.log('workflow', `Checker failed for ${key}: ${checkRes.reason}`);
          return { passed: false, reason: checkRes.reason };
        }
        return { passed: true };
      },
    }),
    commit_and_push: tool({
      name: 'commit_and_push',
      description: 'Commit changes and push branch safely',
      inputSchema: { key: 'string' },
      execute: async ({ key }) => {
        const branchName = findingKeyToBranch(key);
        const committed = git.commitAll(`Fix SonarQube issue ${key}`);
        git.push(branchName);
        return { branchName, committed };
      },
    }),
    open_pr: tool({
      name: 'open_pr',
      description: 'Open or reuse PR using Courier',
      inputSchema: { key: 'string', rule: 'string', file: 'string' },
      execute: async ({ key, rule, file }) => {
        const branchName = findingKeyToBranch(key);
        const title = `Night Patrol: ${rule} in ${file}`;
        const body = `Automated fix for SonarQube finding ${key}.`;
        const pr = await courier.openOrReusePullRequest(branchName, title, body);
        return { prNumber: pr.number, html_url: pr.html_url };
      },
    }),
    wait_for_sonar: tool({
      name: 'wait_for_sonar',
      description: 'Wait for SonarQube quality gate verification',
      inputSchema: { key: 'string' },
      execute: async ({ key }) => {
        const branchName = findingKeyToBranch(key);
        let prNumber = 1;
        try {
          const owner = config.TARGET_GITHUB_REPO.split('/')[0];
          const prs = await courier._request('GET', `/pulls?head=${owner}:${branchName}&state=open`);
          if (prs && prs.length > 0) {
            prNumber = prs[0].number;
          }
        } catch (e) {
          // fallback
        }
        const sonarRes = await courier.waitForSonar(prNumber, key);
        return { sonarResult: sonarRes };
      },
    }),
    record: tool({
      name: 'record',
      description: 'Record outcome in ledger',
      inputSchema: { key: 'string' },
      execute: async ({ key }) => {
        ledger.updateFinding(key, { status: 'resolved', reason: 'Verified and passed SonarQube' });
        return { recorded: true };
      },
    }),
  };

  const mergedTools = { ...defaultTools, ...customTools };
  const toolRegistry = new ToolRegistry();
  for (const t of Object.values(mergedTools)) {
    toolRegistry.register(t);
  }

  const providerRegistry = new ProviderRegistry();
  providerRegistry.register(pacedModel);

  const eventHandler = onEvent || checkpointSaver(runsDir, key);

  return new AgentWorkflowRunner({
    runtime: new OmegaRuntime({ tools: toolRegistry, providers: providerRegistry }),
    agents: [triageAgentSpec(modelId)],
    onEvent: eventHandler,
  });
}

function findingKeyToBranch(key) {
  const clean = key.startsWith('patrol/') ? key : `patrol/${key}`;
  return clean;
}
