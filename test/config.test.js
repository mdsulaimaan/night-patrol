import test from 'node:test';
import assert from 'node:assert';
import { loadConfig, validateConfig } from '../src/config.js';

test('validateConfig throws or exits if required vars are missing', () => {
  const env = { GEMINI_API_KEY: '', GITHUB_TOKEN: '', SONAR_TOKEN: '' };
  // Mock process.exit to test validation failure branch without exiting node
  const originalExit = process.exit;
  let exitedCode = null;
  process.exit = (code) => { exitedCode = code; throw new Error(`exit ${code}`); };

  try {
    assert.throws(() => validateConfig(env), /exit 1/);
    assert.strictEqual(exitedCode, 1);
  } finally {
    process.exit = originalExit;
  }
});

test('loadConfig loads defaults and provided values', () => {
  const env = {
    GEMINI_API_KEY: 'test-gemini',
    GITHUB_TOKEN: 'test-github',
    SONAR_TOKEN: 'test-sonar',
    SHIFT_HOURS: '5',
  };

  const config = loadConfig(env);
  assert.strictEqual(config.GEMINI_API_KEY, 'test-gemini');
  assert.strictEqual(config.SHIFT_HOURS, 5);
  assert.strictEqual(config.TARGET_REPO_DIR, '../vulpy');
  assert.strictEqual(config.SONAR_REGION, 'eu');
});
