/**
 * Fix-one CLI runner script.
 */

import Ledger from './ledger.js';
import GitTool from './tools/git.js';
import SonarClient from './tools/sonar.js';
import TirionRunner from './tools/tirion.js';
import logger from './log.js';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import config from './config.js';

async function runFixOne() {
  const args = process.argv.slice(2);
  const issueKey = args[0];

  if (!issueKey) {
    console.error('Usage: npm run fix-one -- <issue-key>');
    process.exit(1);
  }

  logger.log('fixer', `Starting fix-one for finding key: ${issueKey}`);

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

  // Run pytest in target's .venv
  ledger.updateFinding(finding.key, { status: 'testing' });
  logger.log('fixer', 'Running pytest in target repository...');
  try {
    const venvPython = path.join(config.TARGET_REPO_DIR, '.venv', 'bin', 'pytest');
    const pythonCmd = fs.existsSync(venvPython) ? venvPython : 'pytest';
    const testOutput = execSync(pythonCmd, { cwd: config.TARGET_REPO_DIR, encoding: 'utf8' });
    logger.log('fixer', `Pytest passed:\n${testOutput}`);
    console.log('[Fixer] Pytest passed successfully.');
  } catch (err) {
    logger.log('fixer', `Pytest failed: ${err.message}`);
    ledger.updateFinding(finding.key, { status: 'failed', reason: `Pytest failure: ${err.message}` });
    console.error(`[Fixer Error] Pytest failed: ${err.message}`);
    process.exit(1);
  }

  // Get diff stats
  const stats = git.diffStats();
  logger.log('fixer', `Diff stats: ${stats.shortStat}`);

  ledger.updateFinding(finding.key, { status: 'pr_open', reason: 'Fix verified and tested locally' });

  console.log('\n=== Fixer Summary ===');
  console.log(`Finding Key: ${finding.key}`);
  console.log(`Branch: ${branchName}`);
  console.log(`Diff Summary:\n${stats.summary}`);
  console.log(`\nTirion Summary:\n${tirionResult.finalText}`);
}

runFixOne();
