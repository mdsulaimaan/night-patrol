import test from 'node:test';
import assert from 'node:assert';
import { buildReportData, renderDashboard } from '../src/report-data.js';

const ev = (time, message) => ({ timestamp: `2026-01-01T${time}:00.000Z`, agent: 'shift', message });
const finding = (key, status, reason = '', extra = {}) => ({ key, status, reason, severity: 'MAJOR', rule: 'r', file: 'bad/a.py', line: 1, message: key, prUrl: '', ...extra });

const findings = [
  finding('ok', 'closed', 'Verified and passed SonarQube', { prUrl: 'https://github.com/o/r/pull/8' }),
  finding('rejected', 'closed', 'SonarQube result: still_there', { prUrl: 'https://github.com/o/r/pull/9' }),
  finding('pr', 'waiting', 'already has PR #1', { prUrl: 'https://github.com/o/r/pull/1' }),
  finding('ci', 'skipped', 'Skipped: path .github/x.yml is excluded (.github/ or utils/)'),
  finding('same', 'skipped', 'no change made'),
  finding('quota', 'failed', 'Tirion execution failed'),
  finding('tests', 'failed', 'Pytest execution failed: Command failed'),
  finding('later', 'queued'),
];
const events = [
  ev('20:00', 'shift started'),
  ev('20:20', 'HEARTBEAT counts: closed=0'),
  ev('20:30', 'Starting processing for finding: quota'),
  ev('20:31', 'Tirion subagent error: RESOURCE_EXHAUSTED'),
  ev('20:32', 'Tirion failed for quota'),
  ev('20:45', 'HEARTBEAT counts: closed=0'),
  ev('22:00', 'shift ended cleanly'),
  ev('23:00', 'Generated morning report'),
];
const build = (over = {}) => buildReportData({ findings, events, checkFirst: [], dateStr: '2026-01-01', timezone: 'UTC', ...over });

test('Dashboard counts add up and match the ledger', () => {
  const d = build();
  const { seen, closed, pendingSonar, leftAlone, failed, noOutcome } = d.counts;
  assert.strictEqual(closed + pendingSonar + leftAlone + failed + noOutcome, seen);
  assert.strictEqual(d.stops.reduce((n, s) => n + s.count, 0), seen);
  assert.strictEqual(d.findings.length, seen);
  assert.strictEqual(d.findings.filter(f => f.fate === 'failed').length, failed);
  assert.strictEqual(closed, 1, 'a fix SonarQube rejected is not counted as closed');
  assert.deepStrictEqual(d.failures.map(f => f.count), [1, 1, 1]);
});

test('Dashboard timeline comes from the log', () => {
  const d = build();
  assert.strictEqual(d.events.filter(e => e.kind === 'heartbeat').length, 2);
  assert.strictEqual(d.shift.heartbeatMinutes, 25);
  assert.strictEqual(d.shift.hours, 2, 'lines logged after the shift ended are ignored');
  assert.strictEqual(d.periods[0].from, '2026-01-01T20:31:00.000Z');
  assert.strictEqual(build({ events: events.slice(0, 4) }).shift.endedCleanly, false);
});

test('Dashboard template receives the data safely', () => {
  const nasty = '</script><b>$& $1';
  const html = renderDashboard(build({ checkFirst: [finding(nasty, 'pr_open', '', { prUrl: 'https://github.com/o/r/pull/2' })] }));
  const block = html.match(/id="report-data">([\s\S]*?)<\/script>/)[1];
  assert.strictEqual(JSON.parse(block).checkFirst[0].title, nasty);
});

test('Dashboard renders for a night with no findings or events', () => {
  assert.match(renderDashboard(build({ findings: [], events: [] })), /No issues closed last night\./);
});
