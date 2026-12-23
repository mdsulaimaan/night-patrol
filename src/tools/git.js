/**
 * Git tool helper for Night Patrol operating on TARGET_REPO_DIR.
 */

import { execSync } from 'child_process';
import config from '../config.js';
import logger from '../log.js';

export class GitTool {
  constructor(cfg = config) {
    this.repoDir = cfg.TARGET_REPO_DIR;
    this.githubRepo = cfg.TARGET_GITHUB_REPO;
    this.githubToken = cfg.GITHUB_TOKEN;
  }

  _exec(cmd) {
    let sanitized = cmd;
    if (this.githubToken) {
      sanitized = sanitized.replace(new RegExp(this.githubToken, 'g'), 'REDACTED');
    }
    logger.log('fixer', `Executing git in ${this.repoDir}: ${sanitized}`);
    
    const env = { ...process.env };
    const options = { cwd: this.repoDir, encoding: 'utf8', env };
    if (this.githubToken) {
      const authHeader = `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${this.githubToken}`).toString('base64')}`;
      env.GIT_CONFIG_COUNT = '1';
      env.GIT_CONFIG_KEY_0 = 'http.extraheader';
      env.GIT_CONFIG_VALUE_0 = authHeader;
    }
    return execSync(cmd, options);
  }

  prepareBranch(findingKey) {
    const branchName = findingKey.startsWith('patrol/') ? findingKey : `patrol/${findingKey}`;
    if (!branchName.startsWith('patrol/')) {
      throw new Error(`Refusing branch name that does not start with patrol/: ${branchName}`);
    }

    // Ensure working tree is clean by stashing any leftover changes including untracked files, without touching .venv or deleting anything
    try {
      const status = this._exec('git status --porcelain').trim();
      if (status) {
        logger.log('fixer', 'Stashing leftover uncommitted changes and untracked files before preparing branch...');
        this._exec('git stash push -u -m "night-patrol-auto-stash"');
      }
    } catch (e) {
      logger.log('fixer', `Could not stash leftover changes: ${e.message}`);
    }

    let defaultBranch = 'master';
    try {
      const headRef = this._exec('git symbolic-ref refs/remotes/origin/HEAD').trim();
      const parts = headRef.split('/');
      const refName = parts[parts.length - 1];
      if (refName) {
        defaultBranch = refName;
      }
    } catch (e) {
      // fallback to master
    }

    try {
      this._exec(`git checkout -B ${branchName} origin/${defaultBranch}`);
    } catch (err) {
      try {
        this._exec(`git checkout -B ${branchName} ${defaultBranch}`);
      } catch (err2) {
        this._exec(`git checkout -B ${branchName}`);
      }
    }

    return branchName;
  }

  diffStats() {
    try {
      const diffSummary = this._exec('git diff --stat');
      const filesOutput = this._exec('git diff --name-only').trim();
      const files = filesOutput ? filesOutput.split('\n') : [];
      
      const shortStat = this._exec('git diff --shortstat').trim();
      return {
        summary: diffSummary,
        files,
        shortStat,
      };
    } catch (err) {
      logger.log('fixer', `Failed to get diff stats: ${err.message}`);
      return { summary: '', files: [], shortStat: '' };
    }
  }

  commitAll(message) {
    this._exec('git add -A');
    const status = this._exec('git status --porcelain').trim();
    if (!status) {
      logger.log('fixer', 'No changes to commit.');
      return false;
    }
    this._exec(`git commit -m "${message.replace(/"/g, '\\"')}"`);
    return true;
  }

  push(branchName) {
    if (!branchName.startsWith('patrol/')) {
      throw new Error(`Refusing push for branch name not starting with patrol/: ${branchName}`);
    }
    if (branchName === 'patrol/main' || branchName === 'patrol/master') {
      throw new Error(`Refusing push to protected branch: ${branchName}`);
    }

    this._exec(`git push -u origin ${branchName}`);
  }

  checkRemoteBranchExists(branchName) {
    try {
      const out = this._exec(`git ls-remote --heads origin ${branchName}`).trim();
      return out.length > 0;
    } catch {
      return false;
    }
  }

  deleteRemoteBranch(branchName) {
    if (!branchName.startsWith('patrol/')) return;
    try {
      this._exec(`git push origin --delete ${branchName}`);
    } catch (e) {
      logger.log('fixer', `Could not delete remote branch ${branchName}: ${e.message}`);
    }
  }

  pushBranch(branchName) {
    return this.push(branchName);
  }
}

export default GitTool;
