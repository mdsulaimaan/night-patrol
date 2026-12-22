/**
 * Logging utility for Night Patrol.
 * Writes human-readable lines to runs/<date>/night-shift.log and JSON lines to runs/<date>/events.jsonl.
 * Masks secrets and tokens without corrupting URLs containing words like 'github'.
 */

import fs from 'fs';
import path from 'path';
import config from './config.js';

function getDateString() {
  return new Date().toISOString().slice(0, 10);
}

export function redact(text) {
  if (!text) return '';
  let str = String(text);
  const token = process.env.GITHUB_TOKEN || config.GITHUB_TOKEN;
  if (token && token.length > 4) {
    // Escape special regex chars
    const escaped = token.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    str = str.replace(new RegExp(escaped, 'g'), '[REDACTED]');

    // Also redact base64 form of token or x-access-token:token
    const b64 = Buffer.from(token).toString('base64');
    if (b64.length > 4) {
      str = str.replace(new RegExp(b64, 'g'), '[REDACTED]');
    }
    const b64Auth = Buffer.from(`x-access-token:${token}`).toString('base64');
    if (b64Auth.length > 4) {
      str = str.replace(new RegExp(b64Auth, 'g'), '[REDACTED]');
    }
  }

  // Redact actual token values and their base64 forms and strings that start with github_pat_, ghp_, AIza or squ_
  str = str.replace(/github_pat_[a-zA-Z0-9_]{20,}/g, '[REDACTED]');
  str = str.replace(/ghp_[a-zA-Z0-9]{36}/g, '[REDACTED]');
  str = str.replace(/AIza[0-9A-Za-z-_]{35}/g, '[REDACTED]');
  str = str.replace(/squ_[a-zA-Z0-9]{40,}/g, '[REDACTED]');

  return str;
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
    const cleanMsg = redact(String(message || '')).replace(/[\r\n]/g, '_');
    const humanLine = `[${timestamp}] [${agent.toUpperCase()}] ${cleanMsg}`;

    const jsonRecord = {
      timestamp,
      agent,
      message: redact(message),
      ...meta,
    };

    try {
      fs.appendFileSync(this.logFile, humanLine + '\n', 'utf8');
      fs.appendFileSync(this.jsonlFile, JSON.stringify(jsonRecord) + '\n', 'utf8');
    } catch (err) {
      console.error(`[Logger Error] Failed to write log: ${redact(err.message)}`);
    }

    console.log(humanLine);
  }
}

export const logger = new Logger();
export default logger;
