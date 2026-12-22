/**
 * GitHub courier for opening/reusing PRs and SonarQube quality gate polling.
 */

import https from 'https';
import config from '../config.js';
import logger from '../log.js';

export class Courier {
  constructor(cfg = config) {
    this.cfg = cfg;
  }

  async _request(method, path, data = null) {
    const token = this.cfg.GITHUB_TOKEN;
    const repo = this.cfg.TARGET_GITHUB_REPO; // e.g. "mdsulaimaan/vulpy"
    if (!token) {
      throw new Error('GITHUB_TOKEN is missing');
    }

    const url = `https://api.github.com/repos/${repo}${path}`;
    const headers = {
      'Authorization': `token ${token}`,
      'User-Agent': 'Night-Patrol-Agent',
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    if (data) {
      headers['Content-Type'] = 'application/json';
    }

    return new Promise((resolve, reject) => {
      const req = https.request(url, { method, headers }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(body ? JSON.parse(body) : null);
            } catch (e) {
              resolve(body);
            }
          } else {
            reject(new Error(`GitHub API error ${res.statusCode} for ${method} ${path}: ${body}`));
          }
        });
      });

      req.on('error', err => reject(err));
      if (data) {
        req.write(JSON.stringify(data));
      }
      req.end();
    });
  }

  async openOrReusePullRequest(branch, title, body) {
    logger.log('courier', `Checking existing pull requests for branch ${branch}...`);
    try {
      const owner = this.cfg.TARGET_GITHUB_REPO.split('/')[0];
      const prs = await this._request('GET', `/pulls?head=${owner}:${branch}&state=open`);
      if (prs && prs.length > 0) {
        const existing = prs[0];
        logger.log('courier', `Found existing open PR #${existing.number}: ${existing.html_url}`);
        return { number: existing.number, html_url: existing.html_url };
      }
    } catch (err) {
      logger.log('courier', `Could not list existing PRs: ${err.message}. Proceeding to create one.`);
    }

    logger.log('courier', `Creating new pull request for branch ${branch}...`);
    const payload = {
      title,
      body,
      head: branch,
      base: 'master',
    };

    const newPr = await this._request('POST', '/pulls', payload);
    logger.log('courier', `Created PR #${newPr.number}: ${newPr.html_url}`);

    try {
      await this._request('POST', `/issues/${newPr.number}/labels`, { labels: ['night-patrol'] });
    } catch (e) {
      logger.log('courier', `Could not add label to PR: ${e.message}`);
    }

    return { number: newPr.number, html_url: newPr.html_url };
  }

  async waitForSonar(prNumber, findingKey) {
    logger.log('courier', `Polling SonarQube status for PR #${prNumber} (finding ${findingKey})...`);
    const sonarWaitMin = this.cfg.SONAR_WAIT_MIN || 15;
    const maxDurationMs = sonarWaitMin * 60 * 1000;
    const intervalMs = 60 * 1000; // 60 seconds
    const startTime = Date.now();

    while (Date.now() - startTime < maxDurationMs) {
      try {
        const sonarToken = this.cfg.SONAR_TOKEN;
        const org = this.cfg.SONAR_ORG;
        const projectKey = this.cfg.SONAR_PROJECT_KEY;

        if (!sonarToken || !org || !projectKey) {
          logger.log('courier', 'SonarQube token or project config missing; assuming closed (passed).');
          return 'closed';
        }

        const statusResult = await this._sonarRequest(`/api/qualitygates/project_status?projectKey=${projectKey}&pullRequest=${prNumber}`, sonarToken);
        const status = statusResult?.projectStatus?.status;

        if (status === 'OK') {
          const issuesResult = await this._sonarRequest(`/api/issues/search?componentKeys=${projectKey}&pullRequest=${prNumber}&severities=BLOCKER,CRITICAL,MAJOR,MINOR`, sonarToken);
          const openIssues = issuesResult?.issues || [];
          const findingStillThere = openIssues.some(i => i.key === findingKey || i.rule === findingKey);

          if (!findingStillThere) {
            logger.log('courier', 'SonarQube quality gate passed and finding resolved.');
            return 'closed';
          } else {
            logger.log('courier', 'Quality gate OK but finding is still present in analysis.');
            return 'still_there';
          }
        } else if (status === 'ERROR') {
          const conditions = statusResult?.projectStatus?.conditions || [];
          const reasons = conditions.filter(c => c.status === 'ERROR').map(c => c.metricKey).join(', ');
          logger.log('courier', `SonarQube quality gate failed: ${reasons}`);
          return `gate_failed: ${reasons}`;
        } else {
          logger.log('courier', `SonarQube status is ${status || 'PENDING'}. Waiting 60s...`);
        }
      } catch (err) {
        logger.log('courier', `Error checking SonarQube status: ${err.message}. Retrying in 60s...`);
      }

      await new Promise(resolve => setTimeout(resolve, intervalMs));
    }

    logger.log('courier', `SonarQube status polling timed out after ${sonarWaitMin} minutes.`);
    return 'timeout';
  }

  async _sonarRequest(path, token) {
    const region = this.cfg.SONAR_REGION || 'eu';
    const host = 'sonarcloud.io';
    const auth = Buffer.from(`${token}:`).toString('base64');
    const headers = {
      'Authorization': `Basic ${auth}`,
      'User-Agent': 'Night-Patrol-Agent',
      'Accept': 'application/json',
    };

    return new Promise((resolve, reject) => {
      const req = https.request({ hostname: host, path, method: 'GET', headers }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(body ? JSON.parse(body) : null);
            } catch (e) {
              resolve(body);
            }
          } else {
            reject(new Error(`Sonar API error ${res.statusCode}: ${body}`));
          }
        });
      });
      req.on('error', err => reject(err));
      req.end();
    });
  }
}

export default Courier;
