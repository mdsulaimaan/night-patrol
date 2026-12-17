/**
 * Scout runner script: fetches open findings from SonarQube,
 * adds them to the ledger (preventing duplicates), and prints a short table.
 */

import SonarClient from './tools/sonar.js';
import Ledger from './ledger.js';
import logger from './log.js';

async function runScout() {
  logger.log('scout', 'Starting scout run...');
  const sonar = new SonarClient();
  const ledger = new Ledger();

  try {
    const findings = await sonar.listOpenFindings();
    logger.log('scout', `Fetched ${findings.length} findings from SonarQube.`);

    const added = ledger.addFindings(findings);
    logger.log('scout', `Added ${added} new findings to the ledger.`);

    console.log('\n=== SonarQube Scout Findings ===');
    console.table(
      ledger.findings.map(f => ({
        Key: f.key,
        Severity: f.severity,
        Rule: f.rule,
        File: f.file,
        Line: f.line,
        Status: f.status,
      }))
    );
    console.log(`\nTotal findings in ledger: ${ledger.findings.length} (Newly added: ${added})`);
  } catch (err) {
    logger.log('scout', `Scout run failed: ${err.message}`);
    console.error(`[Scout Error] ${err.message}`);
    process.exit(1);
  }
}

runScout();
