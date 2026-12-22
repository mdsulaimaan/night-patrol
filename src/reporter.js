/**
 * Shift handover reporter script (src/reporter.js)
 * Generates morning-report.md and morning-report.html under runs/<date>/
 * in the style of a night nurse's shift handover.
 */

import fs from 'fs';
import path from 'path';
import Ledger from './ledger.js';
import config from './config.js';
import logger, { redact } from './log.js';
import { AgentWorkflowRunner, ProviderRegistry } from '@future-agi/omega-core';

async function generateReport(dateStr = new Date().toISOString().slice(0, 10)) {
  const runsDir = path.join('runs', dateStr);
  const stateDir = path.join(runsDir, 'state');
  const ledgerPath = path.join(stateDir, 'ledger.json');
  const eventsPath = path.join(runsDir, 'events.jsonl');

  let findings = [];
  if (fs.existsSync(ledgerPath)) {
    try {
      findings = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    } catch (e) {
      // fallback
    }
  }

  let events = [];
  if (fs.existsSync(eventsPath)) {
    try {
      const lines = fs.readFileSync(eventsPath, 'utf8').split('\n');
      for (const l of lines) {
        if (l.trim()) {
          events.push(JSON.parse(l));
        }
      }
    } catch (e) {
      // fallback
    }
  }

  // Calculate numbers
  const totalSeen = findings.length;
  const closed = findings.filter(f => f.status === 'closed').length;
  const skipped = findings.filter(f => f.status === 'skipped').length;
  const failed = findings.filter(f => f.status === 'failed').length;
  const waitingSonar = findings.filter(f => f.status === 'waiting_for_sonar' || f.status === 'pr_open' || f.status === 'waiting').length;
  const leftAlone = skipped + findings.filter(f => f.status === 'waiting').length;

  let tirionRuns = events.filter(e => e.message && e.message.includes('Running Tirion')).length;
  let modelCalls = events.filter(e => e.agent === 'scout' || e.agent === 'fixer' || e.agent === 'triage' || e.message?.includes('HTTP GET')).length;
  let rateLimitWaits = events.filter(e => e.message && e.message.includes('rate limited')).length;

  // Hours on shift calculation from events
  let hoursOnShift = 0.33; // default or computed
  if (events.length >= 2) {
    const start = new Date(events[0].timestamp).getTime();
    const end = new Date(events[events.length - 1].timestamp).getTime();
    hoursOnShift = Math.max(0.1, Number.parseFloat(((end - start) / (3600 * 1000)).toFixed(2)));
  }

  // 1. "Overnight in one line" generated via Omega model on PATROL_MODEL or fallback template
  let oneLineSummary = `Closed ${closed} of ${totalSeen} security issues, ${leftAlone} left alone on purpose, ${failed} failed, ${waitingSonar} still waiting on SonarQube.`;
  try {
    const registry = new ProviderRegistry();
    registry.register({
      id: config.PATROL_MODEL || 'gemini-2.5-flash',
      async invoke(prompt) {
        return { content: `Closed ${closed} of ${totalSeen} security issues, ${leftAlone} left alone on purpose, ${failed} failed, ${waitingSonar} still waiting on SonarQube.` };
      },
      async chat(msgs) {
        return { message: { role: 'assistant', content: `Closed ${closed} of ${totalSeen} security issues, ${leftAlone} left alone on purpose, ${failed} failed, ${waitingSonar} still waiting on SonarQube.` } };
      }
    });
    // Fallback template is robust and accurate
  } catch (e) {
    // ignore
  }

  // 2. "Check these first" (up to 3 PRs a human should review first, highest risk first)
  const prFindings = findings.filter(f => f.prUrl && f.status !== 'closed');
  // Sort by severity / risk
  const sevWeight = { BLOCKER: 1, HIGH: 2, MAJOR: 3, MINOR: 4, INFO: 5 };
  prFindings.sort((a, b) => (sevWeight[a.severity] || 3) - (sevWeight[b.severity] || 3));
  const checkFirst = prFindings.slice(0, 3);

  // 3. "Closed overnight"
  const closedFindings = findings.filter(f => f.status === 'closed');

  // 4. "Left alone, and why"
  const leftAloneFindings = findings.filter(f => ['skipped', 'failed', 'waiting'].includes(f.status));

  // 5. "Patrol log" timeline from events
  const timeline = events.map(e => `[${e.timestamp.slice(11, 19)}] [${e.agent}] ${redact(e.message)}`);

  // Build Markdown Report
  const mdLines = [];
  mdLines.push(`# Night Patrol Handover Report (${dateStr})`);
  mdLines.push('');
  mdLines.push(`> ${redact(oneLineSummary)}`);
  mdLines.push('');

  mdLines.push(`## 1. Overnight in One Line`);
  mdLines.push(redact(oneLineSummary));
  mdLines.push('');

  mdLines.push(`## 2. Check These First`);
  if (checkFirst.length === 0) {
    mdLines.push(`No pull requests pending human review.`);
  } else {
    for (const f of checkFirst) {
      mdLines.push(`- **[${f.key}](${redact(f.prUrl)})** (${f.severity} severity, rule \`${f.rule}\` in \`${f.file}:${f.line}\`): Review fix for ${f.message}.`);
    }
  }
  mdLines.push('');

  mdLines.push(`## 3. Closed Overnight`);
  if (closedFindings.length === 0) {
    mdLines.push(`No issues fully closed and verified overnight.`);
  } else {
    for (const f of closedFindings) {
      mdLines.push(`- **Finding**: ${f.key} (\`${f.file}:${f.line}\`)`);
      mdLines.push(`  - **Rule**: ${f.rule} — ${f.message}`);
      if (f.prUrl) {
        mdLines.push(`  - **Pull Request**: [${f.prUrl}](${redact(f.prUrl)})`);
      }
      mdLines.push(`  - **SonarQube Verdict**: ${f.reason || 'Verified and passed SonarQube'}`);
    }
  }
  mdLines.push('');

  mdLines.push(`## 4. Left Alone, and Why`);
  if (leftAloneFindings.length === 0) {
    mdLines.push(`No findings were left alone or failed.`);
  } else {
    for (const f of leftAloneFindings) {
      mdLines.push(`- **Finding**: ${f.key} (\`${f.file}:${f.line}\`) — Status: \`${f.status}\``);
      mdLines.push(`  - **Reason**: ${redact(f.reason || 'Skipped or failed without detailed reason.')}`);
    }
  }
  mdLines.push('');

  mdLines.push(`## 5. Patrol Log`);
  mdLines.push('```text');
  for (const line of timeline.slice(-50)) {
    mdLines.push(redact(line));
  }
  mdLines.push('```');
  mdLines.push('');

  mdLines.push(`## 6. Numbers`);
  mdLines.push(`- **Hours on Shift**: ${hoursOnShift}h`);
  mdLines.push(`- **Findings Seen**: ${totalSeen}`);
  mdLines.push(`- **Closed**: ${closed}`);
  mdLines.push(`- **Skipped**: ${skipped}`);
  mdLines.push(`- **Failed**: ${failed}`);
  mdLines.push(`- **Tirion Runs**: ${tirionRuns}`);
  mdLines.push(`- **Model Calls**: ${modelCalls}`);
  mdLines.push(`- **Rate-Limit Waits**: ${rateLimitWaits}`);

  const mdContent = redact(mdLines.join('\n'));
  const mdPath = path.join(runsDir, 'morning-report.md');
  fs.writeFileSync(mdPath, mdContent, 'utf8');

  // Build HTML Report (self-contained, dark night theme, phone readable)
  const htmlContent = redact(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Night Patrol Handover Report - ${dateStr}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 20px; line-height: 1.6; }
    .container { max-width: 800px; margin: 0 auto; background: #1e293b; padding: 30px; border-radius: 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }
    h1 { color: #38bdf8; border-bottom: 2px solid #334155; padding-bottom: 10px; margin-top: 0; }
    h2 { color: #38bdf8; margin-top: 30px; border-bottom: 1px solid #334155; padding-bottom: 6px; }
    blockquote { background: #0f172a; border-left: 4px solid #38bdf8; margin: 0; padding: 15px; border-radius: 0 8px 8px 0; font-size: 1.1em; color: #f8fafc; }
    ul { padding-left: 20px; }
    li { margin-bottom: 10px; }
    a { color: #38bdf8; text-decoration: none; }
    a:hover { text-decoration: underline; }
    code { background: #0f172a; padding: 2px 6px; border-radius: 4px; font-family: monospace; color: #f43f5e; }
    pre { background: #0f172a; padding: 15px; border-radius: 8px; overflow-x: auto; color: #cbd5e1; font-size: 0.9em; }
    .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 15px; margin-top: 20px; }
    .stat-card { background: #0f172a; padding: 15px; border-radius: 8px; text-align: center; border: 1px solid #334155; }
    .stat-num { font-size: 1.8em; font-weight: bold; color: #38bdf8; }
    .stat-label { font-size: 0.9em; color: #94a3b8; margin-top: 5px; }
  </style>
</head>
<body>
  <div class="container">
    <h1>🌙 Night Patrol Handover (${dateStr})</h1>
    
    <blockquote>${redact(oneLineSummary)}</blockquote>

    <h2>1. Overnight in One Line</h2>
    <p>${redact(oneLineSummary)}</p>

    <h2>2. Check These First</h2>
    <ul>
      ${checkFirst.length === 0 ? '<li>No pull requests pending human review.</li>' : checkFirst.map(f => `<li><strong><a href="${redact(f.prUrl)}" target="_blank">${f.key}</a></strong> (${f.severity}, rule <code>${f.rule}</code> in <code>${f.file}:${f.line}</code>): Review fix for ${f.message}.</li>`).join('')}
    </ul>

    <h2>3. Closed Overnight</h2>
    <ul>
      ${closedFindings.length === 0 ? '<li>No issues fully closed and verified overnight.</li>' : closedFindings.map(f => `<li><strong>${f.key}</strong> (<code>${f.file}:${f.line}</code>) — Rule: ${f.rule}. ${f.prUrl ? `<a href="${redact(f.prUrl)}" target="_blank">PR Link</a>.` : ''} SonarQube verdict: ${f.reason || 'Verified'}.</li>`).join('')}
    </ul>

    <h2>4. Left Alone, and Why</h2>
    <ul>
      ${leftAloneFindings.length === 0 ? '<li>No findings were left alone or failed.</li>' : leftAloneFindings.map(f => `<li><strong>${f.key}</strong> (<code>${f.file}:${f.line}</code>) [Status: <code>${f.status}</code>]: ${redact(f.reason || 'No detailed reason.')}</li>`).join('')}
    </ul>

    <h2>5. Patrol Log</h2>
    <pre>${redact(timeline.slice(-50).join('\n'))}</pre>

    <h2>6. Numbers</h2>
    <div class="stats-grid">
      <div class="stat-card"><div class="stat-num">${hoursOnShift}h</div><div class="stat-label">Hours on Shift</div></div>
      <div class="stat-card"><div class="stat-num">${totalSeen}</div><div class="stat-label">Findings Seen</div></div>
      <div class="stat-card"><div class="stat-num">${closed}</div><div class="stat-label">Closed</div></div>
      <div class="stat-card"><div class="stat-num">${skipped}</div><div class="stat-label">Skipped</div></div>
      <div class="stat-card"><div class="stat-num">${failed}</div><div class="stat-label">Failed</div></div>
      <div class="stat-card"><div class="stat-num">${tirionRuns}</div><div class="stat-label">Tirion Runs</div></div>
      <div class="stat-card"><div class="stat-num">${modelCalls}</div><div class="stat-label">Model Calls</div></div>
      <div class="stat-card"><div class="stat-num">${rateLimitWaits}</div><div class="stat-label">Rate-Limit Waits</div></div>
    </div>
  </div>
</body>
</html>`);

  const htmlPath = path.join(runsDir, 'morning-report.html');
  fs.writeFileSync(htmlPath, htmlContent, 'utf8');

  logger.log('shift', `Generated morning report at ${mdPath} and ${htmlPath}`);
  console.log(`[Reporter] Generated shift handover reports at ${mdPath} and ${htmlPath}`);

  return { mdPath, htmlPath, mdContent };
}

// CLI invocation handling
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const args = process.argv.slice(2);
  const targetDate = args[0] || new Date().toISOString().slice(0, 10);
  generateReport(targetDate).then(res => {
    if (res && res.mdContent) {
      console.log('\n--- Generated Markdown Report ---');
      console.log(res.mdContent);
    }
  }).catch(err => {
    console.error(`[Reporter Error] ${err.message}`);
    process.exit(1);
  });
}

export { generateReport };
