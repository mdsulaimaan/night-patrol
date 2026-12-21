/**
 * Logging utility for Night Patrol.
 * Writes human-readable lines to runs/<date>/night-shift.log and JSON lines to runs/<date>/events.jsonl.
 */

import fs from 'fs';
import path from 'path';

function getDateString() {
  return new Date().toISOString().slice(0, 10);
}

export class Logger {
  constructor(dateStr = getDateString()) {
    this.dateStr = dateStr;
    this.runsDir = path.join('runs', this.dateStr);
    this.logFile = path.join(this.runsDir, 'night-shift.log');
    this.jsonlFile = path.join(this.runsDir, 'events.jsonl');
    this._ensureDir();
  }

  _ensureDir() {
    if (!fs.existsSync(this.runsDir)) {
      fs.mkdirSync(this.runsDir, { recursive: true });
    }
  }

  log(agent, message, meta = {}) {
    this._ensureDir();
    const timestamp = new Date().toISOString();
    const sanitizedMsg = String(message || '').replace(/[\r\n]/g, '_');
    const humanLine = `[${timestamp}] [${agent.toUpperCase()}] ${sanitizedMsg}`;
    if (Object.keys(meta).length > 0) {
      // append meta summary or stringify if needed for human log
    }

    const jsonRecord = {
      timestamp,
      agent,
      message,
      ...meta,
    };

    try {
      fs.appendFileSync(this.logFile, humanLine + '\n', 'utf8');
      fs.appendFileSync(this.jsonlFile, JSON.stringify(jsonRecord) + '\n', 'utf8');
    } catch (err) {
      console.error(`[Logger Error] Failed to write log: ${err.message}`);
    }

    // Also print to stdout for visibility
    console.log(humanLine);
  }
}

export const logger = new Logger();
export default logger;
