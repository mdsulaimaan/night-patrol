/**
 * Configuration loader and validator for Night Patrol.
 * Loads environment variables and verifies required fields.
 */

import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const REQUIRED_VARS = ['GEMINI_API_KEY', 'GITHUB_TOKEN', 'SONAR_TOKEN'];

export function validateConfig(env = process.env) {
  const missing = REQUIRED_VARS.filter(v => !env[v]);
  if (missing.length > 0) {
    console.error(`[Night Patrol Error] Missing required environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }
}

export function loadConfig(env = process.env) {
  validateConfig(env);

  return {
    GEMINI_API_KEY: env.GEMINI_API_KEY,
    GITHUB_TOKEN: env.GITHUB_TOKEN,
    SONAR_TOKEN: env.SONAR_TOKEN,
    TARGET_REPO_DIR: env.TARGET_REPO_DIR || '../vulpy',
    TARGET_GITHUB_REPO: env.TARGET_GITHUB_REPO || '',
    SONAR_ORG: env.SONAR_ORG || '',
    SONAR_PROJECT_KEY: env.SONAR_PROJECT_KEY || '',
    SONAR_REGION: env.SONAR_REGION || 'eu',
    PATROL_MODEL: env.PATROL_MODEL || 'gemini-2.5-flash',
    TIRION_BIN: env.TIRION_BIN || 'tirion',
    // Minimum gap in seconds between model calls and Tirion runs
    MODEL_CALL_GAP_SEC: parseInt(env.MODEL_CALL_GAP_SEC || '20', 10),
    // Base wait time in seconds for rate limit retries
    RATE_LIMIT_BASE_WAIT_SEC: parseInt(env.RATE_LIMIT_BASE_WAIT_SEC || '60', 10),
    // Maximum number of retries for rate limits before re-queueing
    RATE_LIMIT_MAX_RETRIES: parseInt(env.RATE_LIMIT_MAX_RETRIES || '5', 10),
    SHIFT_HOURS: Number.parseFloat(env.SHIFT_HOURS || '7'),
    PAUSE_BETWEEN_FINDINGS_MIN: parseInt(env.PAUSE_BETWEEN_FINDINGS_MIN || '12', 10),
    MAX_PRS_PER_NIGHT: parseInt(env.MAX_PRS_PER_NIGHT || '15', 10),
    MAX_FILES_PER_FIX: parseInt(env.MAX_FILES_PER_FIX || '3', 10),
    MAX_LINES_PER_FIX: parseInt(env.MAX_LINES_PER_FIX || '80', 10),
    TIRION_TIMEOUT_SEC: parseInt(env.TIRION_TIMEOUT_SEC || '900', 10),
    SONAR_WAIT_MIN: parseInt(env.SONAR_WAIT_MIN || '15', 10),
    VORTEX_ENABLED: env.VORTEX_ENABLED === 'true',
  };
}

export default loadConfig();
