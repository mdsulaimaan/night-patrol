import test from 'node:test';
import assert from 'node:assert';
import SonarClient from '../src/tools/sonar.js';
import fs from 'fs';
import path from 'path';

test('SonarClient listOpenFindings parses sample responses and sorts by severity', async () => {
  const client = new SonarClient({
    SONAR_TOKEN: 'mock-token',
    SONAR_PROJECT_KEY: 'vulpy-project',
    SONAR_REGION: 'eu',
  });

  // Mock global fetch
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    if (url.includes('/api/issues/search')) {
      return {
        ok: true,
        json: async () => ({
          issues: [
            { key: 'ISSUE-1', rule: 'rule:sql-injection', severity: 'MAJOR', component: 'vulpy-project:app.py', line: 15, message: 'SQL injection found' },
            { key: 'ISSUE-2', rule: 'rule:xss', severity: 'BLOCKER', component: 'vulpy-project:index.js', line: 42, message: 'XSS found' },
          ],
          paging: { total: 2 },
        }),
      };
    }
    if (url.includes('/api/hotspots/search')) {
      return {
        ok: true,
        json: async () => ({
          hotspots: [
            { key: 'HOTSPOT-1', ruleKey: 'rule:crypto', vulnerabilityProbability: 'HIGH', component: 'vulpy-project:crypto.py', line: 8, message: 'Weak crypto' },
          ],
          paging: { total: 1 },
        }),
      };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const findings = await client.listOpenFindings();
    assert.strictEqual(findings.length, 3);
    // Should be sorted by severity (BLOCKER/HIGH first)
    assert.strictEqual(findings[0].severity, 'BLOCKER');
    assert.strictEqual(findings[1].severity, 'HIGH');
    assert.strictEqual(findings[2].severity, 'MAJOR');
    assert.strictEqual(findings[0].key, 'ISSUE-2');
  } finally {
    global.fetch = originalFetch;
  }
});

test('SonarClient getRuleDescription parses sample response', async () => {
  const client = new SonarClient({
    SONAR_TOKEN: 'mock-token',
    SONAR_PROJECT_KEY: 'vulpy-project',
    SONAR_REGION: 'eu',
  });

  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    if (url.includes('/api/rules/show')) {
      return {
        ok: true,
        json: async () => ({
          rule: { name: 'SQL Injection Rule', htmlDesc: '<p>Fix SQL injection</p>' },
        }),
      };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const desc = await client.getRuleDescription('rule:sql-injection');
    assert.strictEqual(desc.name, 'SQL Injection Rule');
    assert.strictEqual(desc.description, '<p>Fix SQL injection</p>');
  } finally {
    global.fetch = originalFetch;
  }
});
