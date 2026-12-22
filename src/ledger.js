/**
 * Ledger management for Night Patrol.
 * Persists the crew's findings state at runs/<date>/state/ledger.json using atomic writes.
 */

import fs from 'fs';
import path from 'path';

function getDateString() {
  return new Date().toISOString().slice(0, 10);
}

export class Ledger {
  constructor(dateStr = getDateString()) {
    this.dateStr = dateStr;
    this.stateDir = path.join('runs', this.dateStr, 'state');
    this.ledgerPath = path.join(this.stateDir, 'ledger.json');
    this.findings = [];
    this.load();
  }

  _ensureDir() {
    if (!fs.existsSync(this.stateDir)) {
      fs.mkdirSync(this.stateDir, { recursive: true });
    }
  }

  load() {
    try {
      if (fs.existsSync(this.ledgerPath)) {
        const data = fs.readFileSync(this.ledgerPath, 'utf8');
        this.findings = JSON.parse(data);
      } else {
        this.findings = [];
      }
    } catch (err) {
      console.error(`[Ledger Error] Failed to load ledger: ${err.message}`);
      this.findings = [];
    }
  }

  save() {
    this._ensureDir();
    const tempPath = `${this.ledgerPath}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tempPath, JSON.stringify(this.findings, null, 2), 'utf8');
      fs.renameSync(tempPath, this.ledgerPath);
    } catch (err) {
      if (fs.existsSync(tempPath)) {
        try { fs.unlinkSync(tempPath); } catch {}
      }
      throw new Error(`Failed to save ledger atomically: ${err.message}`);
    }
  }

  addFindings(newFindings) {
    let addedCount = 0;
    for (const f of newFindings) {
      const key = f.key || `${f.file}:${f.line}:${f.rule}`;
      const existing = this.findings.find(item => item.key === key);
      if (!existing) {
        this.findings.push({
          key,
          rule: f.rule || 'unknown',
          severity: f.severity || 'INFO',
          file: f.file || '',
          line: f.line || 0,
          message: f.message || '',
          status: f.status || 'queued',
          reason: f.reason || '',
          branch: f.branch || '',
          prUrl: f.prUrl || '',
          attempts: f.attempts || 0,
          timestamps: {
            created: new Date().toISOString(),
            updated: new Date().toISOString(),
          },
        });
        addedCount++;
      }
    }
    if (addedCount > 0) {
      this.save();
    }
    return addedCount;
  }

  getNextQueued() {
    // Sort queued findings: bad/ app code first, skip .github/ and utils/
    const queued = this.findings.filter(f => f.status === 'queued');
    queued.sort((a, b) => {
      const isBadA = a.file.startsWith('bad/');
      const isBadB = b.file.startsWith('bad/');
      if (isBadA && !isBadB) return -1;
      if (!isBadA && isBadB) return 1;
      return 0;
    });
    return queued[0] || null;
  }

  updateFinding(key, updates) {
    const finding = this.findings.find(f => f.key === key);
    if (!finding) return false;

    Object.assign(finding, updates);
    if (!finding.timestamps) {
      finding.timestamps = {};
    }
    finding.timestamps.updated = new Date().toISOString();
    this.save();
    return true;
  }

  getSummary() {
    const summary = {
      total: this.findings.length,
      queued: 0,
      triaging: 0,
      fixing: 0,
      testing: 0,
      pr_open: 0,
      waiting_for_sonar: 0,
      closed: 0,
      skipped: 0,
      failed: 0,
    };

    for (const f of this.findings) {
      if (summary[f.status] !== undefined) {
        summary[f.status]++;
      }
    }
    return summary;
  }
}

export default Ledger;
