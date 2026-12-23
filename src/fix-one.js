/**
 * Fix-one CLI runner script.
 */

import Ledger from './ledger.js';
import GitTool from './tools/git.js';
import SonarClient from './tools/sonar.js';
import TirionRunner from './tools/tirion.js';
import Checker from './tools/checks.js';
import Courier from './tools/github.js';
import logger from './log.js';
import fs from 'fs';
import path from 'path';
import { execSync, execFileSync } from 'child_process';
import config from './config.js';

async function runFixOne() {
  const args = process.argv.slice(2);
  const prFlagIndex = args.indexOf('--pr');
  const withPr = prFlagIndex !== -1;
  if (withPr) {
    args.splice(prFlagIndex, 1);
  }
  const issueKey = args[0];

  if (!issueKey) {
    console.error('Usage: npm run fix-one [--pr] -- <issue-key>');
    process.exit(1);
  }

  logger.log('fixer', `Starting fix-one for finding key: ${issueKey} (withPr: ${withPr})`);

  const ledger = new Ledger();
  let finding = ledger.findings.find(f => f.key === issueKey);

  if (!finding) {
    // If not in ledger yet, fetch open findings or scan ledger
    const sonar = new SonarClient();
    const findings = await sonar.listOpenFindings();
    ledger.addFindings(findings);
    finding = ledger.findings.find(f => f.key === issueKey);
  }

  if (!finding) {
    console.error(`[Fixer Error] Finding with key '${issueKey}' not found in ledger or SonarQube.`);
    process.exit(1);
  }

  const git = new GitTool();
  const branchName = git.prepareBranch(finding.key);
  ledger.updateFinding(finding.key, { status: 'fixing', branch: branchName, attempts: (finding.attempts || 0) + 1 });

  // Fetch rule description
  const sonar = new SonarClient();
  const ruleDesc = await sonar.getRuleDescription(finding.rule);

  // Render brief template
  const templatePath = path.join('prompts', 'fix-brief.md');
  let template = fs.readFileSync(templatePath, 'utf8');
  template = template
    .replace('{{rule}}', finding.rule)
    .replace('{{file}}', finding.file)
    .replace('{{line}}', finding.line.toString())
    .replace('{{message}}', finding.message)
    .replace('{{severity}}', finding.severity)
    .replace('{{ruleDescription}}', ruleDesc.description);

  const briefDir = path.join('runs', ledger.dateStr, 'briefs');
  if (!fs.existsSync(briefDir)) {
    fs.mkdirSync(briefDir, { recursive: true });
  }
  const briefPath = path.join(briefDir, `${finding.key.replace(/[:\/]/g, '_')}.md`);
  fs.writeFileSync(briefPath, template, 'utf8');

  // Run Tirion
  const tirion = new TirionRunner();
  let tirionResult;
  try {
    tirionResult = await tirion.runFix({
      briefPath: path.resolve(briefPath),
      targetDir: config.TARGET_REPO_DIR,
    });
  } catch (err) {
    logger.log('fixer', `Tirion execution threw error: ${err.message}`);
    if (err.exitCode === 75) {
      ledger.updateFinding(finding.key, { status: 'queued', reason: 'retry_later exit 75' });
      console.log('[Fixer] Vortex check requested retry later (exit 75). Finding reset to queued.');
      process.exit(75);
    }
    ledger.updateFinding(finding.key, { status: 'failed', reason: err.message });
    console.error(`[Fixer Error] ${err.message}`);
    process.exit(1);
  }

  if (tirionResult.outcome === 'retry_later') {
    logger.log('fixer', `Tirion requested retry later for ${finding.key}`);
    ledger.updateFinding(finding.key, { status: 'queued', reason: 'retry_later exit 75' });
    console.log('[Fixer] Tirion exited with 75 (retry later). Finding reset to queued.');
    return;
  }

  if (tirionResult.outcome === 'failed') {
    logger.log('fixer', `Tirion failed for ${finding.key}`);
    ledger.updateFinding(finding.key, { status: 'failed', reason: 'Tirion execution failed' });
    console.error('[Fixer Error] Tirion execution failed.');
    process.exit(1);
  }

  // Run Checker (pytest + guard rails)
  ledger.updateFinding(finding.key, { status: 'testing' });
  const checker = new Checker();
  const checkResult = checker.runChecks({ targetDir: config.TARGET_REPO_DIR });
  if (!checkResult.passed) {
    logger.log('fixer', `Guard rails or pytest failed: ${checkResult.reason}`);
    ledger.updateFinding(finding.key, { status: 'failed', reason: checkResult.reason });
    console.error(`[Fixer Error] Guard rail check failed: ${checkResult.reason}`);
    process.exit(1);
  }
  console.log('[Fixer] Pytest and guard rail checks passed successfully.');

  // Get diff stats
  const stats = git.diffStats();
  logger.log('fixer', `Diff stats: ${stats.shortStat}`);

  ledger.updateFinding(finding.key, { status: 'pr_open', reason: 'Fix verified and tested locally' });

  console.log('\n=== Fixer Summary ===');
  console.log(`Finding Key: ${finding.key}`);
  console.log(`Branch: ${branchName}`);
  console.log(`Diff Summary:\n${stats.summary}`);
  console.log(`\nTirion Summary:\n${tirionResult.finalText}`);

  if (withPr) {
    // Push branch and open or reuse PR using Courier
    try {
      git.pushBranch(branchName);
    } catch (e) {
      console.log(`[Courier] Push branch warning/error: ${e.message}`);
    }

    const courier = new Courier();
    const ruleTitle = ruleDesc.name || finding.rule;
    const title = `Night Patrol: ${ruleTitle} in ${finding.file}`;
    let testDiff = '';
    try {
      testDiff = execFileSync('/usr/bin/git', ['diff', 'origin/master', '--', 'tests/'], { cwd: config.TARGET_REPO_DIR, encoding: 'utf8' });
    } catch (e) {
      // ignore diff error if no origin/master
    }
    const body = `### Finding\n- **Key**: ${finding.key}\n- **Rule**: ${ruleTitle} (${finding.rule})\n- **File**: \`${finding.file}:${finding.line}\`\n- **Message**: ${finding.message}\n\n### Tirion's Summary\n${tirionResult.finalText}\n\n### Proving Test\n\`\`\`python\n${testDiff || 'See tests/ directory'}\n\`\`\`\n\nOpened by Night Patrol overnight. Not merged: a human reviews it in the morning.`;

    const pr = await courier.openOrReusePullRequest(branchName, title, body);
    console.log(`\nPull Request Link: ${pr.html_url}`);

    // Wait for SonarQube quality gate / analysis result
    const sonarResult = await courier.waitForSonar(pr.number, finding.key).catch(err => {
      logger.log('courier', `SonarQube wait failed: ${err.message}`);
      return 'error';
    });
    console.log(`SonarQube Result: ${sonarResult}`);
  }
}

runFixOne().catch(err => {
  console.error(`[FixOne Fatal Error] ${err.message}`);
  process.exit(1);
});
