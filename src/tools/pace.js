/**
 * Pacing and rate-limit handling utility for model calls and Tirion runs.
 */

import logger from '../log.js';
import config from '../config.js';

class Pacer {
  constructor(cfg = config) {
    this.cfg = cfg;
    this.lastCallTime = 0;
    this.queue = Promise.resolve();
  }

  async acquire(customGapSec) {
    const gapMs = (customGapSec !== undefined ? customGapSec : (this.cfg.MODEL_CALL_GAP_SEC || 20)) * 1000;
    
    // Serialize execution through a promise queue
    let release;
    const nextInLine = new Promise(resolve => {
      release = resolve;
    });

    const previousQueue = this.queue;
    this.queue = nextInLine;

    await previousQueue;

    try {
      const now = Date.now();
      const elapsed = now - this.lastCallTime;
      if (elapsed < gapMs) {
        const waitTime = gapMs - elapsed;
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
      this.lastCallTime = Date.now();
    } finally {
      release();
    }
  }

  isRateLimitError(err) {
    if (!err) return false;
    const code = err.exitCode || err.status || err.statusCode;
    if (code === 75 || code === 429) {
      return true;
    }
    const msg = String(err.message || err.stderr || err.stdout || '').toLowerCase();
    return msg.includes('rate limit') || msg.includes('quota') || msg.includes('resource_exhausted') || msg.includes('429');
  }

  async executeWithRateLimitRetry(fn, customConfig = {}) {
    const baseWaitSec = customConfig.baseWaitSec !== undefined ? customConfig.baseWaitSec : (this.cfg.RATE_LIMIT_BASE_WAIT_SEC || 60);
    const maxRetries = customConfig.maxRetries !== undefined ? customConfig.maxRetries : (this.cfg.RATE_LIMIT_MAX_RETRIES || 5);
    const gapSec = customConfig.gapSec;

    let attempt = 0;
    while (true) {
      await this.acquire(gapSec);
      try {
        return await fn();
      } catch (err) {
        if (this.isRateLimitError(err)) {
          attempt++;
          if (attempt > maxRetries) {
            logger.log('pacer', `Rate limit still exceeded after ${maxRetries} retries. Re-queueing finding.`);
            const queueErr = new Error(`Rate limit exceeded after ${maxRetries} retries: ${err.message}`);
            queueErr.requeue = true;
            throw queueErr;
          }
          const waitSec = baseWaitSec * Math.pow(2, attempt - 1);
          const waitMinStr = waitSec >= 60 ? `${(waitSec / 60).toFixed(1)} min` : `${waitSec} sec`;
          logger.log('pacer', `rate limited, waiting ${waitMinStr}, try ${attempt} of ${maxRetries}: ${err.message}`);
          await new Promise(resolve => setTimeout(resolve, waitSec * 1000));
          continue;
        }
        throw err;
      }
    }
  }
}

export const pacer = new Pacer();
export default pacer;
