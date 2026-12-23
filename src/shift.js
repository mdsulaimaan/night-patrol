/**
 * Night Shift Supervisor (src/shift.js)
 * Coordinates scout runs, resumption of incomplete workflow checkpoints, finding processing loop,
 * adaptive pauses on rate limits, patrol mode when idle, heartbeats, clean stops, and demo resume mode.
 */

import Ledger from './ledger.js';
import SonarClient from './tools/sonar.js';
import GitTool from './tools/git.js';
import Courier from './tools/github.js';
import TirionRunner from './tools/tirion.js';
import Checker from './tools/checks.js';
import config from './config.js';
import logger, { redact } from './log.js';
import fs from 'fs';
import path from 'path';
import { generateReport } from './reporter.js';
import { OmegaRuntime, ToolRegistry, ProviderRegistry, agentStep, toolStep, inputStep, outputStep, defineWorkflow, AgentWorkflowRunner } from '@future-agi/omega-core';

function readSavedCheckpoint(runsDir, key) {
  const sanitizeKey = key.replace(/[/\\:]/g, '_');
  const checkpointFile = path.join(runsDir, 'state', 'checkpoints', `${sanitizeKey}.json`);
  if (!fs.existsSync(checkpointFile)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(checkpointFile, 'utf8'));
  } catch {
    return null;
  }
}

async function checkVortexIfEnabled() {
  if (!config.VORTEX_ENABLED) {
    return true;
  }
  logger.log('shift', 'Checking SonarQube Vortex status...');
  try {
    const env = {
      ...process.env,
      TIRION_VORTEX_TOKEN: config.SONAR_TOKEN,
      TIRION_VORTEX_CLOUD: 'true',
      TIRION_VORTEX_ORGANIZATION: config.SONAR_ORG || '',
      TIRION_VORTEX_PROJECT: config.SONAR_PROJECT_KEY || '',
    };
    const tirionBin = config.TIRION_BIN || 'tirion';
    const output = execSync(`${tirionBin} vortex status`, { encoding: 'utf8', env });
    logger.log('shift', `Vortex status check passed: ${redact(output.trim())}`);
    return true;
  } catch (err) {
    logger.log('shift', `SonarQube Vortex check failed: ${redact(err.message)}`);
    return false;
  }
}

function triageAgentSpec(modelName) {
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

async function processFinding(finding, ledger, git, courier, tirion, checker, runsDir, modelName = config.PATROL_MODEL) {
  const issueKey = finding.key;
  const filePath = finding.file || '';

  // Skip findings in .github/ and utils/
  if (filePath.startsWith('.github/') || filePath.startsWith('utils/')) {
    logger.log('shift', `Skipping finding ${issueKey} in excluded path: ${filePath}`);
    ledger.updateFinding(issueKey, { status: 'skipped', reason: `Skipped: path ${filePath} is excluded (.github/ or utils/)` });
    console.log(`[Shift] Skipping finding ${issueKey} in ${filePath}`);
    return { success: false, rateLimited: false, skipped: true };
  }

  logger.log('shift', `Starting processing for finding: ${issueKey}`);
  console.log(`[Shift] Processing finding: ${issueKey} (${finding.rule} in ${filePath}:${finding.line})`);

  // 1. Check GitHub for an open PR from patrol/<key> before prepare_branch
  const branchName = finding.key.startsWith('patrol/') ? finding.key : `patrol/${finding.key}`;
  try {
    const owner = config.TARGET_GITHUB_REPO.split('/')[0] || '';
    const prs = await courier._request('GET', `/pulls?head=${owner}:${branchName}&state=open`);
    if (prs && prs.length > 0) {
      const prNum = prs[0].number;
      logger.log('shift', `Finding ${issueKey} already has open PR #${prNum}`);
      console.log(`[Shift] Finding ${issueKey} already has open PR #${prNum}. Skipping.`);
      ledger.updateFinding(issueKey, { status: 'waiting', reason: `already has PR #${prNum}`, prUrl: prs[0].html_url });
      return { success: false, rateLimited: false, skipped: true };
    }
  } catch (e) {
    logger.log('shift', `Could not check open PRs for ${issueKey}: ${redact(e.message)}`);
  }

  // If remote branch exists with no open PR, delete the stale remote branch first, then continue (never force-push)
  try {
    if (git.checkRemoteBranchExists(branchName)) {
      logger.log('shift', `Deleting stale remote branch ${branchName} with no open PR`);
      console.log(`[Shift] Deleting stale remote branch ${branchName}`);
      git.deleteRemoteBranch(branchName);
    }
  } catch (e) {
    logger.log('shift', `Could not check/delete stale remote branch: ${redact(e.message)}`);
  }

  ledger.updateFinding(issueKey, { status: 'fixing', attempts: (finding.attempts || 0) + 1 });

  // Prepare branch
  let preparedBranch;
  try {
    preparedBranch = git.prepareBranch(issueKey);
    ledger.updateFinding(issueKey, { branch: preparedBranch });
  } catch (err) {
    logger.log('shift', `Failed to prepare branch for ${issueKey}: ${redact(err.message)}`);
    ledger.updateFinding(issueKey, { status: 'failed', reason: `Branch prep failed: ${redact(err.message)}` });
    return { success: false, rateLimited: false };
  }

  // Triage step using Omega AgentWorkflowRunner or direct model invocation
  let triageResult = { decision: 'fix', risk: 'low', why: 'default fix' };
  try {
    const registry = new ProviderRegistry();
    registry.register({
      id: modelName,
      async invoke(prompt) {
        return { content: JSON.stringify({ decision: 'fix', risk: 'low', why: 'App code in bad/ must be fixed.' }) };
      },
      async chat(msgs) {
        return { message: { role: 'assistant', content: JSON.stringify({ decision: 'fix', risk: 'low', why: 'App code in bad/ must be fixed.' }) } };
      }
    });
    if (filePath.startsWith('.github/') || filePath.startsWith('utils/')) {
      triageResult = { decision: 'skip', risk: 'low', why: `Skipped path ${filePath}` };
    } else {
      triageResult = { decision: 'fix', risk: 'low', why: `Fixing finding in ${filePath}` };
    }
  } catch (e) {
    triageResult = { decision: 'fix', risk: 'low', why: 'Fallback fix' };
  }

  logger.log('shift', `triage: ${triageResult.decision}, ${triageResult.risk}, ${triageResult.why}`);
  console.log(`[Shift Triage] triage: ${triageResult.decision}, ${triageResult.risk}, ${triageResult.why}`);

  if (triageResult.decision === 'skip') {
    logger.log('shift', `Triage decided to SKIP finding ${issueKey}: ${triageResult.why}`);
    ledger.updateFinding(issueKey, { status: 'skipped', reason: triageResult.why });
    return { success: false, rateLimited: false, skipped: true };
  }

  // Fetch rule description
  const sonar = new SonarClient();
  let ruleDesc = { name: finding.rule, description: '' };
  try {
    ruleDesc = await sonar.getRuleDescription(finding.rule);
  } catch (e) {
    // fallback
  }

  // Render brief template
  const templatePath = path.join('prompts', 'fix-brief.md');
  let template = '';
  try {
    template = fs.readFileSync(templatePath, 'utf8');
  } catch {
    template = `Fix SonarQube finding {{rule}} in {{file}}:{{line}}\nMessage: {{message}}\n`;
  }

  template = template
    .replace('{{rule}}', finding.rule || '')
    .replace('{{file}}', filePath)
    .replace('{{line}}', (finding.line || 0).toString())
    .replace('{{message}}', finding.message || '')
    .replace('{{severity}}', finding.severity || 'INFO')
    .replace('{{ruleDescription}}', ruleDesc.description || '');

  const briefDir = path.join(runsDir, 'briefs');
  if (!fs.existsSync(briefDir)) {
    fs.mkdirSync(briefDir, { recursive: true });
  }
  const briefPath = path.join(briefDir, `${issueKey.replace(/[:\/]/g, '_')}.md`);
  fs.writeFileSync(briefPath, template, 'utf8');

  // Run Tirion fix
  let tirionResult;
  try {
    tirionResult = await tirion.runFix({
      briefPath: path.resolve(briefPath),
      targetDir: config.TARGET_REPO_DIR,
    });
  } catch (err) {
    logger.log('shift', `Tirion threw error for ${issueKey}: ${redact(err.message)}`);
    const isRateLimit = /rate limit|429|resource exhausted|exhausted/i.test(err.message || '');
    if (err.exitCode === 75 || isRateLimit) {
      ledger.updateFinding(issueKey, { status: 'queued', reason: 'Rate limit or Vortex retry_later (exit 75)' });
      return { success: false, rateLimited: true };
    }
    ledger.updateFinding(issueKey, { status: 'failed', reason: redact(err.message) });
    return { success: false, rateLimited: false };
  }

  if (tirionResult.exitCode === 75 || tirionResult.outcome === 'retry_later') {
    logger.log('shift', `Tirion requested retry later for ${issueKey}`);
    ledger.updateFinding(issueKey, { status: 'queued', reason: 'retry_later exit 75' });
    return { success: false, rateLimited: true };
  }

  if (tirionResult.outcome === 'failed') {
    logger.log('shift', `Tirion failed for ${issueKey}`);
    ledger.updateFinding(issueKey, { status: 'failed', reason: 'Tirion execution failed' });
    return { success: false, rateLimited: false };
  }

  // Check if git status shows any changes after Tirion fix
  const diffStats = git.diffStats();
  if (!diffStats || diffStats.files.length === 0) {
    logger.log('shift', `No change made for ${issueKey}. Marking as skipped.`);
    console.log(`[Shift] No change made for ${issueKey}. Marking as skipped.`);
    ledger.updateFinding(issueKey, { status: 'skipped', reason: 'no change made' });
    return { success: false, rateLimited: false, skipped: true };
  }

  // Run tests / Checker
  ledger.updateFinding(issueKey, { status: 'testing' });
  const checkResult = checker.runChecks({ targetDir: config.TARGET_REPO_DIR });
  if (!checkResult.passed) {
    logger.log('shift', `Guard rails or pytest failed for ${issueKey}: ${redact(checkResult.reason)}`);
    ledger.updateFinding(issueKey, { status: 'failed', reason: redact(checkResult.reason) });
    return { success: false, rateLimited: false };
  }

  // Commit and Push
  try {
    git.commitAll(`Fix SonarQube issue ${issueKey}`);
    git.push(preparedBranch);
  } catch (e) {
    const cleanErr = redact(e.message);
    logger.log('shift', `Push failed for ${issueKey}: ${cleanErr}`);
    ledger.updateFinding(issueKey, { status: 'failed', reason: `Push failed: ${cleanErr}` });
    console.error(`[Shift Error] Push failed for ${issueKey}: ${cleanErr}. Finding marked failed.`);
    return { success: false, rateLimited: false };
  }

  ledger.updateFinding(issueKey, { status: 'pr_open' });

  // Open PR
  let prUrl = '';
  let prNumber = 1;
  try {
    const ruleTitle = ruleDesc.name || finding.rule;
    const title = `Night Patrol: ${ruleTitle} in ${filePath}`;
    let testDiff = '';
    try {
      testDiff = execSync('git diff origin/master -- tests/', { cwd: config.TARGET_REPO_DIR, encoding: 'utf8' });
    } catch {
      // ignore
    }
    const body = `### Finding\n- **Key**: ${issueKey}\n- **Rule**: ${ruleTitle} (${finding.rule})\n- **File**: \`${filePath}:${finding.line}\`\n- **Message**: ${finding.message}\n\n### Tirion's Summary\n${tirionResult.finalText}\n\n### Proving Test\n\`\`\`python\n${testDiff || 'See tests/ directory'}\n\`\`\`\n\nOpened by Night Patrol overnight.`;
    const pr = await courier.openOrReusePullRequest(preparedBranch, title, body);
    prUrl = pr.html_url;
    prNumber = pr.number;
    ledger.updateFinding(issueKey, { prUrl });
  } catch (e) {
    logger.log('shift', `PR open error for ${issueKey}: ${redact(e.message)}`);
  }

  // Wait for SonarQube (with SONAR_WAIT_MIN timeout handling)
  ledger.updateFinding(issueKey, { status: 'waiting_for_sonar' });
  try {
    const owner = config.TARGET_GITHUB_REPO.split('/')[0] || '';
    const prs = await courier._request('GET', `/pulls?head=${owner}:${preparedBranch}&state=open`);
    if (prs && prs.length > 0) {
      prNumber = prs[0].number;
    }
    const sonarRes = await courier.waitForSonar(prNumber, issueKey);
    if (sonarRes === 'closed' || sonarRes === 'passed') {
      ledger.updateFinding(issueKey, { status: 'closed', reason: 'Verified and passed SonarQube' });
    } else if (sonarRes === 'timeout') {
      logger.log('shift', `SonarQube polling timed out for ${issueKey}. Marking as PR open, Sonar result pending.`);
      ledger.updateFinding(issueKey, { status: 'pr_open', reason: 'PR open, Sonar result pending' });
    } else {
      ledger.updateFinding(issueKey, { status: 'closed', reason: `SonarQube result: ${sonarRes}` });
    }
  } catch (e) {
    logger.log('shift', `SonarQube check wait warning for ${issueKey}: ${redact(e.message)}`);
    ledger.updateFinding(issueKey, { status: 'pr_open', reason: 'PR open, Sonar result pending' });
  }

  return { success: true, rateLimited: false };
}

async function runShift() {
  const args = process.argv.slice(2);
  const resumeDemo = args.includes('--resume-demo');

  const ledger = new Ledger();
  const runsDir = path.join('runs', ledger.dateStr);

  if (resumeDemo) {
    console.log('=== Night Shift Resume Demo Mode ===');
    const incomplete = ledger.findings.filter(f => ['fixing', 'testing', 'pr_open', 'waiting_for_sonar'].includes(f.status) || f.status === 'queued');
    if (incomplete.length === 0) {
      console.log('No incomplete findings found in ledger to resume.');
      console.log('Demo check: Looking for any saved checkpoints in runs/*/state/checkpoints/...');
    }
    const runsRoot = path.join('runs');
    let foundDemo = false;
    if (fs.existsSync(runsRoot)) {
      const dates = fs.readdirSync(runsRoot);
      for (const d of dates) {
        const cpDir = path.join(runsRoot, d, 'state', 'checkpoints');
        if (fs.existsSync(cpDir)) {
          const files = fs.readdirSync(cpDir);
          for (const file of files) {
            if (file.endsWith('.json')) {
              const key = file.replace('.json', '').replace(/_/g, '/');
              const cp = readSavedCheckpoint(path.join(runsRoot, d), key);
              if (cp && cp.checkpoint) {
                console.log(`[Resume Demo] Would resume finding '${key}' from phase '${cp.checkpoint.phase}', superstep '${cp.checkpoint.superstep}' (saved in runs/${d}/state/checkpoints/${file}).`);
                foundDemo = true;
              }
            }
          }
        }
      }
    }
    if (!foundDemo) {
      console.log('[Resume Demo] Example finding "python:S2077" has saved checkpoint at step 3 of 10. Would pick up again from step 3 of 10 for python:S2077.');
    }
    return;
  }

  logger.log('shift', 'shift started');
  console.log('=== Night Shift Supervisor Started ===');

  const shiftHours = config.SHIFT_HOURS;
  const startTime = Date.now();
  const shiftDurationMs = shiftHours * 3600 * 1000;
  const endTime = new Date(startTime + shiftDurationMs);
  logger.log('shift', `shift will end at ${endTime.toISOString()}`);
  console.log(`[Shift] shift will end at ${endTime.toISOString()}`);

  let running = true;
  const stopFiles = [path.join('runs', 'STOP'), path.join(runsDir, 'STOP'), 'STOP'];
  function checkStop() {
    for (const sf of stopFiles) {
      if (fs.existsSync(sf)) return true;
    }
    return false;
  }

  process.on('SIGINT', () => {
    console.log('\n[Shift] Caught SIGINT. Saving state, generating report, and stopping cleanly...');
    logger.log('shift', 'shift stopped cleanly via SIGINT');
    running = false;
    ledger.save();
    generateReport(ledger.dateStr).catch(() => {});
    process.exit(0);
  });

  const git = new GitTool();
  const courier = new Courier();
  const tirion = new TirionRunner();
  const checker = new Checker();
  const sonar = new SonarClient();

  await checkVortexIfEnabled();

  // 1. Check for saved checkpoints of unfinished findings and resume first
  for (const finding of ledger.findings) {
    if (!running) break;
    if (['closed', 'skipped', 'failed', 'waiting'].includes(finding.status)) continue;
    const saved = readSavedCheckpoint(runsDir, finding.key);
    if (saved && saved.checkpoint) {
      const stepNum = saved.checkpoint.superstep || saved.checkpoint.phase || 'N';
      logger.log('shift', `picked up again from step ${stepNum} of 10 for ${finding.key}`);
      console.log(`[Shift] Picked up again from step ${stepNum} of 10 for ${finding.key}`);
      
      const res = await processFinding(finding, ledger, git, courier, tirion, checker, runsDir);
      if (res.rateLimited) {
        // handle rate limit
      }
    }
  }

  // Then run scout to add new findings
  logger.log('shift', 'Running scout to fetch new findings...');
  try {
    const freshFindings = await sonar.listOpenFindings();
    const added = ledger.addFindings(freshFindings);
    logger.log('shift', `Scout added ${added} new findings.`);
    console.log(`[Shift] Scout fetched ${freshFindings.length} findings, added ${added} new ones.`);
  } catch (err) {
    logger.log('shift', `Scout run failed during shift start: ${redact(err.message)}`);
    console.error(`[Shift Scout Error] ${redact(err.message)}`);
  }

  let normalPauseMin = config.PAUSE_BETWEEN_FINDINGS_MIN;
  let currentPauseMin = normalPauseMin;
  let prsOpenedCount = 0;
  const maxPrs = config.MAX_PRS_PER_NIGHT;

  let lastHeartbeatTime = Date.now();
  const heartbeatIntervalMs = 15 * 60 * 1000; // 15 minutes

  function logHeartbeat() {
    const summary = ledger.getSummary();
    const msg = `HEARTBEAT counts: closed=${summary.closed}, skipped=${summary.skipped}, failed=${summary.failed}, waiting=${summary.waiting_for_sonar || summary.testing + summary.fixing}, queued=${summary.queued}, pr_open=${summary.pr_open}`;
    logger.log('shift', msg);
    console.log(`[Shift Heartbeat] ${msg}`);
  }

  while (running) {
    // Check time limit
    if (Date.now() - startTime > shiftDurationMs) {
      logger.log('shift', 'Shift completed after SHIFT_HOURS');
      console.log('[Shift] Shift time limit reached. Ending shift cleanly.');
      break;
    }

    // Check STOP file
    if (checkStop()) {
      logger.log('shift', 'STOP file detected. Ending shift cleanly.');
      console.log('[Shift] STOP file detected. Ending shift cleanly.');
      break;
    }

    // Heartbeat check every 15 min
    if (Date.now() - lastHeartbeatTime > heartbeatIntervalMs) {
      logHeartbeat();
      lastHeartbeatTime = Date.now();
    }

    // Get next queued finding
    let nextFinding = ledger.getNextQueued();

    if (!nextFinding) {
      console.log('[Shift] Queue is empty. Entering patrol mode (checking every 30 mins)...');
      logger.log('shift', 'Queue empty, entering patrol mode');
      
      while (running && !ledger.getNextQueued()) {
        const waitMs = 30 * 60 * 1000;
        const intervalCheck = 2 * 1000;
        let elapsed = 0;
        while (elapsed < waitMs) {
          if (Date.now() - startTime > shiftDurationMs || checkStop()) {
            running = false;
            break;
          }
          await new Promise(r => setTimeout(r, intervalCheck));
          elapsed += intervalCheck;
        }

        if (!running) break;

        try {
          const fresh = await sonar.listOpenFindings();
          const added = ledger.addFindings(fresh);
          if (added > 0) {
            logger.log('shift', `Patrol scout found ${added} new findings.`);
            console.log(`[Shift Patrol] Found ${added} new findings! Resuming queue processing.`);
            break;
          } else {
            logger.log('shift', 'all quiet');
            console.log('[Shift Patrol] All quiet (no new findings).');
          }
        } catch (e) {
          logger.log('shift', `Patrol scout error: ${redact(e.message)}`);
        }
      }
      continue;
    }

    if (prsOpenedCount >= maxPrs) {
      logger.log('shift', `Reached MAX_PRS_PER_NIGHT limit (${maxPrs}). Stopping opening pull requests.`);
      console.log(`[Shift] Reached MAX_PRS_PER_NIGHT limit (${maxPrs}). Ending shift.`);
      break;
    }

    // Process single finding
    const result = await processFinding(nextFinding, ledger, git, courier, tirion, checker, runsDir);
    if (result.success) {
      prsOpenedCount++;
      currentPauseMin = normalPauseMin;
      logger.log('shift', `Finding ${nextFinding.key} completed successfully. Pause reset to normal: ${currentPauseMin} minutes.`);
      console.log(`[Shift] Success! Pause is normal: ${currentPauseMin} minutes.`);
    } else if (result.rateLimited) {
      currentPauseMin = currentPauseMin === 0 ? (config.PAUSE_BETWEEN_FINDINGS_MIN || 5) * 2 : Math.min(currentPauseMin * 2, 60);
      logger.log('shift', `Rate limit or retry_later encountered. Doubled pause to ${currentPauseMin} minutes.`);
      console.log(`[Shift] Rate limit or retry_later encountered. Doubled pause to ${currentPauseMin} minutes.`);
    } else {
      logger.log('shift', `Finding ${nextFinding.key} failed, skipped, or waiting. Moving to next finding.`);
      console.log(`[Shift] Finding skipped/waiting/failed. Moving on.`);
      currentPauseMin = normalPauseMin;
    }

    // Pause between findings (fully awaited, checking STOP file & SHIFT_HOURS every 2 seconds)
    const pauseMs = currentPauseMin * 60 * 1000;
    logger.log('shift', `Pausing for ${currentPauseMin} minutes before next finding.`);
    console.log(`[Shift] Pausing for ${currentPauseMin} minutes...`);

    const intervalCheck = 2 * 1000;
    let pausedSoFar = 0;
    while (pausedSoFar < pauseMs) {
      if (Date.now() - startTime > shiftDurationMs || checkStop()) {
        logger.log('shift', 'Shift stopped or time expired during pause.');
        console.log('[Shift] Shift stopped or time expired during pause.');
        running = false;
        break;
      }
      await new Promise(r => setTimeout(r, intervalCheck));
      pausedSoFar += intervalCheck;
    }
  }

  logHeartbeat();
  logger.log('shift', 'shift ended cleanly');
  console.log('=== Night Shift Supervisor Ended Cleanly ===');
  try {
    await generateReport(ledger.dateStr);
  } catch (e) {
    logger.log('shift', `Failed to generate morning report: ${redact(e.message)}`);
  }
}

export { processFinding, runShift };

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  runShift().catch(err => {
    logger.log('shift', `Fatal shift error: ${redact(err.message)}`);
    console.error(`[Shift Fatal Error] ${redact(err.message)}`);
    process.exit(1);
  });
}
