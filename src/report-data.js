/**
 * Turns one night's ledger and event log into the data the morning dashboard draws.
 * Everything shown comes from those two files, so the page can't drift from what happened.
 * renderDashboard() then drops that data into templates/morning-report.html.
 */

import fs from 'fs';

const TEMPLATE_URL = new URL('../templates/morning-report.html', import.meta.url);
const PLACEHOLDER = '__REPORT_DATA__';

const SAFETY = [
  { rule: 'Never merges', detail: 'A person merges every pull request.' },
  { rule: 'Never pushes to master', detail: 'Works only on its own branches.' },
  { rule: 'One branch per issue', detail: 'One issue, one branch, one pull request.' },
  { rule: 'Skips open pull requests', detail: 'Leaves an issue alone if a pull request already exists.' },
  { rule: 'Guard rails', detail: 'Size limits on every change, and a cap on pull requests per night.' },
  { rule: 'Stop file', detail: 'Create runs/STOP and the shift ends cleanly after the current step.' },
];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Lists distinct values, with a count after any that repeat. */
function tallyItems(values) {
  const seen = new Map();
  for (const v of values) seen.set(v, (seen.get(v) || 0) + 1);
  return [...seen].map(([v, n]) => (n > 1 ? `${v} (${n} findings)` : v));
}

/** Finds which findings failed right after a Gemini quota error. */
function quotaFailures(events) {
  const keys = new Set();
  let sawQuota = false;
  for (const e of events) {
    const msg = e.message || '';
    if (msg.startsWith('Starting processing for finding')) sawQuota = false;
    if (msg.includes('RESOURCE_EXHAUSTED')) sawQuota = true;
    const failed = msg.match(/^Tirion failed for (\S+)/);
    if (failed && sawQuota) keys.add(failed[1]);
  }
  return keys;
}

/** Decides where a finding stopped in the pipeline, and why. */
function classify(f, quotaKeys) {
  const reason = f.reason || '';
  switch (f.status) {
    case 'queued': return { at: 'scout', fate: 'noOutcome', group: 'queued' };
    case 'waiting': return { at: 'triage', fate: 'waiting', group: 'waiting' };
    case 'skipped':
      if (reason === 'no change made') return { at: 'fixer', fate: 'skipped', group: 'noChange' };
      if (reason.includes('is excluded')) return { at: 'triage', fate: 'skipped', group: 'excluded' };
      return { at: 'triage', fate: 'skipped', group: 'otherSkip' };
    case 'closed':
      // The shift also stores "closed" when SonarQube rejects the fix; only the reason tells them apart.
      if (/^SonarQube result: (?!closed|passed)/.test(reason)) return { at: 'sonar', fate: 'failed', group: 'sonar' };
      return { at: 'sonar', fate: 'closed', group: 'closed' };
    case 'pr_open':
    case 'waiting_for_sonar': return { at: 'sonar', fate: 'pending', group: 'pending' };
    case 'failed':
      if (reason.startsWith('Push failed')) return { at: 'courier', fate: 'failed', group: 'push' };
      if (reason.startsWith('Pytest execution failed')) return { at: 'checker', fate: 'failed', group: 'pytest' };
      if (/^(Too many|Smoke tests|Dependency|Guard rail)/.test(reason)) return { at: 'checker', fate: 'failed', group: 'guard' };
      if (quotaKeys.has(f.key)) return { at: 'fixer', fate: 'failed', group: 'quota' };
      return { at: 'fixer', fate: 'failed', group: 'fixer' };
    default: return { at: 'fixer', fate: 'noOutcome', group: 'interrupted' };
  }
}

const STOP_LABELS = {
  queued: 'never started before the shift ended',
  waiting: 'already have a pull request',
  excluded: 'outside the allowed paths',
  otherSkip: 'skipped by triage',
  noChange: 'skipped, Tirion made no change',
  quota: 'failed on Gemini quota',
  fixer: 'failed in Tirion or setup',
  interrupted: 'still in progress when the shift ended',
  pytest: 'failed pytest',
  guard: 'failed the guard rails',
  push: 'failed to push',
  sonar: 'not confirmed by SonarQube',
  pending: 'waiting for SonarQube',
  closed: 'confirmed closed',
};

function describeFailures(groups, quotaEvents) {
  const n = g => (groups[g] || []).length;
  const reasons = g => tallyItems(groups[g].map(f => f.reason || 'No reason recorded')).slice(0, 3).join('; ');
  const out = [];
  if (n('quota')) out.push({
    title: 'Gemini’s quota ran out', count: n('quota'), evidence: 'RESOURCE_EXHAUSTED',
    impact: `Google refused ${plural(quotaEvents.length, 'Tirion run')}. The crew marked the findings failed and moved on instead of waiting.`,
    fix: 'Raise the Gemini quota, or make the crew pause and retry on quota errors.',
  });
  if (n('pytest')) out.push({
    title: 'Pytest failed after the fix', count: n('pytest'), evidence: 'Pytest execution failed',
    impact: 'None of these fixes could go on to a pull request. The log doesn’t record which tests failed.',
    fix: 'Run pytest in the target checkout to see the failing tests, and look for test files left over from earlier fixes.',
  });
  if (n('guard')) out.push({
    title: 'Stopped by the guard rails', count: n('guard'), evidence: reasons('guard'),
    impact: 'The change broke a safety limit, so no pull request was opened.',
    fix: 'Fix these by hand, or split them into smaller changes.',
  });
  if (n('fixer')) out.push({
    title: 'Tirion or its setup failed', count: n('fixer'), evidence: reasons('fixer'),
    impact: 'No usable fix was produced.', fix: 'Check the fixer lines in night-shift.log.',
  });
  if (n('push')) out.push({
    title: 'The push to GitHub failed', count: n('push'), evidence: reasons('push'),
    impact: 'The fix passed its checks but never reached a pull request.', fix: 'Check the GitHub token and the remote branch.',
  });
  if (n('sonar')) out.push({
    title: 'SonarQube didn’t confirm the fix', count: n('sonar'), evidence: reasons('sonar'),
    impact: 'The pull request is open, but the issue isn’t confirmed as fixed.', fix: 'Review these pull requests by hand.',
  });
  return out;
}

/**
 * @param {{findings: object[], events: object[], checkFirst: object[], dateStr: string,
 *   targetRepo?: string, timezone?: string, now?: Date}} input
 */
export function buildReportData({ findings, events, checkFirst, dateStr, targetRepo = '', timezone, now = new Date() }) {
  const tz = timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  // Use the latest shift in the log, and ignore anything written after it ended.
  const startIdx = Math.max(0, events.findLastIndex(e => e.message === 'shift started'));
  let night = events.slice(startIdx);
  const endIdx = night.findIndex(e => e.message === 'shift ended cleanly');
  if (endIdx >= 0) night = night.slice(0, endIdx + 1);
  const start = night[0]?.timestamp || null;
  const end = night.at(-1)?.timestamp || null;
  const hours = start ? Math.round((Date.parse(end) - Date.parse(start)) / 360000) / 10 : null;

  const matching = text => night.filter(e => (e.message || '').includes(text));
  const beats = matching('HEARTBEAT');
  const quota = matching('RESOURCE_EXHAUSTED');
  const tirionRuns = matching('Running Tirion').length;

  const quotaKeys = quotaFailures(events);
  const groups = {};
  const stopMap = new Map();
  const fates = { closed: 0, pending: 0, waiting: 0, skipped: 0, failed: 0, noOutcome: 0 };
  for (const f of findings) {
    const { at, fate, group } = classify(f, quotaKeys);
    (groups[group] ||= []).push(f);
    fates[fate]++;
    const stop = stopMap.get(group) || { at, fate, count: 0, label: STOP_LABELS[group] };
    stop.count++;
    stopMap.set(group, stop);
  }
  const n = g => (groups[g] || []).length;
  const stoppedAt = stage => [...stopMap.values()].filter(s => s.at === stage).reduce((sum, s) => sum + s.count, 0);
  const sentToFix = findings.length - stoppedAt('scout') - stoppedAt('triage');
  const passedChecks = stoppedAt('courier') + stoppedAt('sonar');

  const failures = describeFailures(groups, quota);
  const closedText = fates.closed ? `${plural(fates.closed, 'issue')} closed last night.` : 'No issues closed last night.';
  const causes = { quota: 'hit Gemini’s quota', pytest: 'failed pytest', guard: 'broke a guard rail', fixer: 'failed in Tirion or setup', push: 'couldn’t be pushed', sonar: 'weren’t confirmed by SonarQube' };
  const causeText = Object.keys(causes).filter(n).map(g => `${n(g)} ${causes[g]}`).join(', ');
  const verdict = fates.failed ? `${closedText} ${plural(fates.failed, 'fix', 'fixes')} failed: ${causeText}.` : closedText;
  const reviewCount = findings.filter(f => f.prUrl && classify(f, quotaKeys).fate !== 'closed').length;
  const summary = [
    reviewCount ? `${plural(reviewCount, 'pull request is', 'pull requests are')} waiting for your review.` : 'No pull requests are waiting for you.',
    n('queued') ? `${plural(n('queued'), 'finding was', 'findings were')} still in the queue when the shift ended.` : '',
  ].filter(Boolean).join(' ');

  const gaps = beats.slice(1).map((b, i) => Date.parse(b.timestamp) - Date.parse(beats[i].timestamp)).sort((a, b) => a - b);
  const heartbeatMinutes = gaps.length ? Math.round(gaps[Math.floor(gaps.length / 2)] / 60000) : null;

  const leftAlone = [];
  const at = f => `${f.file}:${f.line}`;
  if (n('waiting')) leftAlone.push({
    reason: 'Already has a pull request', count: n('waiting'),
    detail: 'Left alone so the crew never opens a second pull request for the same issue.',
    items: groups.waiting.map(f => `PR #${(f.prUrl || '').split('/').pop()}: ${at(f)}`),
  });
  if (n('excluded')) leftAlone.push({
    reason: 'Outside the paths the crew may change', count: n('excluded'),
    detail: 'CI settings and certificate scripts are off limits.', items: tallyItems(groups.excluded.map(f => f.file)),
  });
  if (n('noChange')) leftAlone.push({
    reason: 'Tirion made no change', count: n('noChange'),
    detail: 'Tirion ran but left the code as it was, so there was nothing to test.', items: groups.noChange.map(at),
  });
  if (n('otherSkip')) leftAlone.push({
    reason: 'Skipped by triage', count: n('otherSkip'), detail: 'Triage judged these unsafe to fix overnight.',
    items: groups.otherSkip.map(f => `${at(f)}: ${f.reason || 'no reason recorded'}`),
  });

  return {
    schema: 1,
    project: 'Night Patrol',
    target: targetRepo ? { name: targetRepo, url: `https://github.com/${targetRepo}` } : null,
    generatedAt: now.toISOString(),
    shift: { date: dateStr, start, end, timezone: tz, timezoneLabel: `${tz.split('/').pop().replace(/_/g, ' ')} time`, hours, endedCleanly: endIdx >= 0, heartbeatMinutes },
    verdict,
    summary,
    counts: {
      seen: findings.length, closed: fates.closed, pendingSonar: fates.pending, waitingOnPr: fates.waiting,
      skipped: fates.skipped, leftAlone: fates.waiting + fates.skipped, failed: fates.failed, noOutcome: fates.noOutcome,
    },
    stats: { tirionRuns, rateLimitWaits: matching('rate limited, waiting').length },
    pipeline: [
      { id: 'scout', name: 'Scout', does: 'Reads open issues from SonarQube', value: findings.length, unit: 'findings read' },
      { id: 'triage', name: 'Triage', does: 'Decides what is safe to fix tonight', value: sentToFix, unit: 'sent on to fix' },
      { id: 'fixer', name: 'Tirion fixer', does: 'Writes the fix and a test that proves it', value: tirionRuns, unit: tirionRuns === 1 ? 'Tirion run' : 'Tirion runs' },
      { id: 'checker', name: 'Checker', does: 'Runs pytest and the guard rails', value: passedChecks, unit: 'passed' },
      { id: 'courier', name: 'Courier', does: 'Opens one pull request per issue', value: findings.filter(f => f.prUrl && f.status !== 'waiting').length, unit: 'new pull requests' },
      { id: 'sonar', name: 'SonarQube', does: 'Checks each pull request again', value: fates.closed, unit: 'issues confirmed closed' },
      { id: 'reporter', name: 'Reporter', does: 'Writes this report' },
    ],
    stops: [...stopMap.values()],
    periods: quota.length ? [{
      from: quota[0].timestamp, to: quota.at(-1).timestamp, kind: 'trouble', label: 'first Gemini quota error',
      detail: `${plural(quota.length, 'Tirion run')} hit the quota between here and the last error.`,
    }] : [],
    events: night.flatMap(e => {
      const msg = e.message || '';
      const as = (kind, text) => [{ t: e.timestamp, kind, text }];
      if (msg === 'shift started') return as('start', 'Shift started');
      if (msg.startsWith('HEARTBEAT')) return as('heartbeat', 'Heartbeat');
      if (msg.includes('RESOURCE_EXHAUSTED')) return as('failure', 'Gemini quota error');
      if (msg.startsWith('Pytest execution failed')) return as('failure', 'Pytest failed');
      return e === night.at(-1) ? as('end', 'Shift ended') : [];
    }),
    // One entry per finding: where it stopped, and when (null if the crew never got to it).
    findings: findings.map(f => {
      const { at: stage, fate, group } = classify(f, quotaKeys);
      return {
        file: f.file, line: f.line, title: f.message, severity: f.severity, stage, fate,
        outcome: group === 'waiting' ? 'already has a pull request' : STOP_LABELS[group],
        t: group === 'queued' ? null : f.timestamps?.updated || null,
      };
    }),
    checkFirst: checkFirst.map(f => ({
      number: Number((f.prUrl || '').split('/').pop()) || null,
      title: f.message, file: f.file, line: f.line, rule: f.rule, url: f.prUrl,
      status: { waiting: 'Already open when the shift checked', closed: 'SonarQube didn’t confirm the fix' }[f.status] || 'Opened this shift, not confirmed by SonarQube yet',
      why: `${f.severity.charAt(0)}${f.severity.slice(1).toLowerCase()} severity. ${f.status === 'waiting' ? 'The crew left this finding alone so it wouldn’t open a second pull request.' : 'The crew wrote this fix last night.'}`,
    })),
    failures,
    leftAlone,
    safety: SAFETY,
  };
}

/** True when a finding has a pull request that a person still needs to look at. */
export function needsReview(f) {
  return Boolean(f.prUrl) && classify(f, new Set()).fate !== 'closed';
}

/** Puts the data into the HTML template. "<" is escaped so no finding text can close the script tag. */
export function renderDashboard(data) {
  const template = fs.readFileSync(TEMPLATE_URL, 'utf8');
  if (!template.includes(PLACEHOLDER)) throw new Error(`Dashboard template has no ${PLACEHOLDER} placeholder`);
  const json = JSON.stringify(data, null, 1).replace(/</g, '\\u003c');
  return template.replace(PLACEHOLDER, () => json);
}
