/**
 * Guard rail checks and pytest verification for Night Patrol fixes.
 */

import { execSync, execFileSync } from 'child_process';
import path from 'path';
import config from '../config.js';
import logger from '../log.js';

export class Checker {
  constructor(cfg = config) {
    this.cfg = cfg;
  }

  runChecks({ targetDir = this.cfg.TARGET_REPO_DIR }) {
    logger.log('checker', 'Running pytest verification...');
    try {
      // Run pytest in target repo
      const pytestPath = path.join(targetDir, '.venv', 'bin', 'pytest');
      const cmd = `${pytestPath}`;
      execSync(cmd, { cwd: targetDir, encoding: 'utf8' });
      logger.log('checker', 'Pytest passed successfully.');
    } catch (err) {
      const msg = `Pytest execution failed: ${err.message}`;
      logger.log('checker', msg);
      return { passed: false, reason: msg };
    }

    logger.log('checker', 'Checking guard rails...');
    try {
      // 1. Check max files and changed lines
      const diffStat = execFileSync('/usr/bin/git', ['diff', '--stat', 'origin/master'], { cwd: targetDir, encoding: 'utf8' });
      // Example stat line: " bad/libuser.py | 2 +-" or " 2 files changed, 2 insertions(+), 2 deletions(-)"
      const filesChangedOutput = execFileSync('/usr/bin/git', ['diff', '--name-only', 'origin/master'], { cwd: targetDir, encoding: 'utf8' }).trim();
      const files = filesChangedOutput ? filesChangedOutput.split('\n').filter(Boolean) : [];

      // Exclude new test files if desired, or check total changed files excluding tests
      const nonTestFiles = files.filter(f => !f.startsWith('tests/'));
      if (nonTestFiles.length > this.cfg.MAX_FILES_PER_FIX) {
        return { passed: false, reason: `Too many source files changed: ${nonTestFiles.length} (max allowed: ${this.cfg.MAX_FILES_PER_FIX})` };
      }

      // Check total changed lines (insertions + deletions)
      const numStat = execFileSync('/usr/bin/git', ['diff', '--numstat', 'origin/master'], { cwd: targetDir, encoding: 'utf8' }).trim();
      let totalLinesChanged = 0;
      if (numStat) {
        for (const line of numStat.split('\n')) {
          const [added, deleted] = line.split('\t');
          if (added !== '-' && deleted !== '-') {
            totalLinesChanged += parseInt(added || '0', 10) + parseInt(deleted || '0', 10);
          }
        }
      }

      if (totalLinesChanged > this.cfg.MAX_LINES_PER_FIX) {
        return { passed: false, reason: `Too many lines changed: ${totalLinesChanged} (max allowed: ${this.cfg.MAX_LINES_PER_FIX})` };
      }

      // 2. No change to smoke tests (tests/test_smoke.py)
      const smokeDiff = execFileSync('/usr/bin/git', ['diff', 'origin/master', '--', 'tests/test_smoke.py'], { cwd: targetDir, encoding: 'utf8' }).trim();
      if (smokeDiff) {
        return { passed: false, reason: 'Smoke tests (tests/test_smoke.py) were modified.' };
      }

      // 3. No new dependencies (check package.json or requirements.txt if modified)
      const pkgDiff = files.includes('package.json') || files.includes('requirements.txt') || files.includes('pyproject.toml');
      if (pkgDiff) {
        return { passed: false, reason: 'Dependency configuration files (package.json, requirements.txt, pyproject.toml) were modified.' };
      }

      logger.log('checker', 'All guard rails passed.');
      return { passed: true };
    } catch (err) {
      const msg = `Guard rail check error: ${err.message}`;
      logger.log('checker', msg);
      return { passed: false, reason: msg };
    }
  }
}

export default Checker;
