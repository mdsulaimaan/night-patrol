/**
 * SonarQube Cloud Web API client for Night Patrol (Scout).
 */

import config from '../config.js';
import logger from '../log.js';

const REGION_URLS = {
  eu: 'https://sonarcloud.io',
  us: 'https://api.us.sonarcloud.io',
};

export class SonarClient {
  constructor(cfg = config) {
    this.cfg = cfg;
    const region = (cfg.SONAR_REGION || 'eu').toLowerCase();
    this.baseUrl = REGION_URLS[region] || REGION_URLS.eu;
    this.token = cfg.SONAR_TOKEN;
    this.projectKey = cfg.SONAR_PROJECT_KEY;
    this.organization = cfg.SONAR_ORG;
  }

  async _fetchWithRetry(url, options = {}, retries = 3, delayMs = 2000) {
    const authHeader = `Bearer ${this.token}`;
    const headers = {
      'Authorization': authHeader,
      'Accept': 'application/json',
      ...options.headers,
    };

    let lastError;
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        logger.log('scout', `HTTP GET ${url.replace(this.token, 'REDACTED')} (attempt ${attempt}/${retries})`);
        const res = await fetch(url, { ...options, headers });
        if (!res.ok) {
          const bodyText = await res.text();
          throw new Error(`SonarQube API error ${res.status}: ${bodyText}`);
        }
        return await res.json();
      } catch (err) {
        lastError = err;
        logger.log('scout', `HTTP error on attempt ${attempt}: ${err.message}`);
        if (attempt < retries) {
          await new Promise(resolve => setTimeout(resolve, delayMs * attempt));
        }
      }
    }
    throw lastError;
  }

  async listOpenFindings() {
    const findings = [];
    const severityOrder = { BLOCKER: 1, HIGH: 2, MAJOR: 3, MINOR: 4, INFO: 5 };

    // 1. Fetch Issues (VULNERABILITY)
    let page = 1;
    let pageSize = 100;
    let hasMore = true;

    while (hasMore) {
      const params = new URLSearchParams({
        projectKeys: this.projectKey,
        types: 'VULNERABILITY',
        statuses: 'OPEN,CONFIRMED,REOPENED',
        p: page.toString(),
        ps: pageSize.toString(),
      });
      if (this.organization) {
        params.append('organization', this.organization);
      }

      const url = `${this.baseUrl}/api/issues/search?${params.toString()}`;
      const data = await this._fetchWithRetry(url);

      if (data.issues) {
        for (const issue of data.issues) {
          // component format is usually projectKey:filePath, extract filePath
          const file = issue.component ? issue.component.replace(`${this.projectKey}:`, '') : '';
          findings.push({
            key: issue.key,
            rule: issue.rule,
            severity: issue.severity || 'MAJOR',
            file,
            line: issue.line || 0,
            message: issue.message || '',
            type: 'VULNERABILITY',
            status: 'queued',
          });
        }
      }

      if (data.paging && page * pageSize < data.paging.total) {
        page++;
      } else {
        hasMore = false;
      }
    }

    // 2. Fetch Security Hotspots (TO_REVIEW)
    page = 1;
    hasMore = true;
    while (hasMore) {
      const params = new URLSearchParams({
        projectKey: this.projectKey,
        status: 'TO_REVIEW',
        p: page.toString(),
        ps: pageSize.toString(),
      });

      const url = `${this.baseUrl}/api/hotspots/search?${params.toString()}`;
      const data = await this._fetchWithRetry(url);

      if (data.hotspots) {
        for (const hotspot of data.hotspots) {
          const file = hotspot.component ? hotspot.component.replace(`${this.projectKey}:`, '') : '';
          findings.push({
            key: hotspot.key,
            rule: hotspot.ruleKey || hotspot.rule || 'hotspot',
            severity: hotspot.vulnerabilityProbability || 'HIGH',
            file,
            line: hotspot.line || 0,
            message: hotspot.message || '',
            type: 'SECURITY_HOTSPOT',
            status: 'queued',
          });
        }
      }

      if (data.paging && page * pageSize < (data.paging.total || 0)) {
        page++;
      } else {
        hasMore = false;
      }
    }

    // Sort by severity (BLOCKER/HIGH first)
    findings.sort((a, b) => {
      const sevA = severityOrder[a.severity.toUpperCase()] || 3;
      const sevB = severityOrder[b.severity.toUpperCase()] || 3;
      return sevA - sevB;
    });

    return findings;
  }

  async getRuleDescription(ruleKey) {
    try {
      const params = new URLSearchParams({ key: ruleKey });
      if (this.organization) {
        params.append('organization', this.organization);
      }
      const url = `${this.baseUrl}/api/rules/show?${params.toString()}`;
      const data = await this._fetchWithRetry(url);
      if (data.rule) {
        return {
          name: data.rule.name || ruleKey,
          description: data.rule.htmlDesc || data.rule.markdownDesc || 'No description available',
        };
      }
    } catch (err) {
      logger.log('scout', `Failed to fetch rule description for ${ruleKey}: ${err.message}`);
    }
    return { name: ruleKey, description: 'No description available' };
  }

  async pullRequestStatus(prNumber) {
    // Check quality gate status for PR analysis
    try {
      const params = new URLSearchParams({
        projectKey: this.projectKey,
        pullRequest: prNumber.toString(),
      });
      const url = `${this.baseUrl}/api/qualitygates/project_status?${params.toString()}`;
      const data = await this._fetchWithRetry(url);
      if (data.projectStatus) {
        return {
          status: data.projectStatus.status || 'PENDING',
          conditions: data.projectStatus.conditions || [],
        };
      }
    } catch (err) {
      logger.log('scout', `Quality gate status pending or unavailable for PR ${prNumber}: ${err.message}`);
      return { status: 'pending', conditions: [] };
    }
    return { status: 'pending', conditions: [] };
  }
}

export default SonarClient;
