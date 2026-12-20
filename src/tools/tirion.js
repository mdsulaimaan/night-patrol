/**
 * Tirion command subagent runner for Night Patrol using @future-agi/omega-core.
 */

import { CommandSubagentRunner, createShellSubagentProfile, LocalSandbox, InMemoryTraceSink } from '@future-agi/omega-core';
import path from 'path';
import { execSync } from 'child_process';
import config from '../config.js';
import logger from '../log.js';

export class TirionRunner {
  constructor(cfg = config) {
    this.cfg = cfg;
  }

  async checkVortex() {
    if (!this.cfg.VORTEX_ENABLED) {
      logger.log('fixer', 'Vortex checks are off (VORTEX_ENABLED is false).');
      return true;
    }

    logger.log('fixer', 'Checking SonarQube Vortex status...');
    try {
      const env = {
        ...process.env,
        TIRION_VORTEX_TOKEN: this.cfg.SONAR_TOKEN,
        TIRION_VORTEX_CLOUD: 'true',
        TIRION_VORTEX_ORGANIZATION: this.cfg.SONAR_ORG || '',
        TIRION_VORTEX_PROJECT: this.cfg.SONAR_PROJECT_KEY || '',
      };
      const output = execSync('tirion vortex status', { encoding: 'utf8', env });
      logger.log('fixer', `Vortex status check passed: ${output.trim()}`);
      return true;
    } catch (err) {
      logger.log('fixer', `SonarQube Vortex check failed: ${err.message}. Retrying later (exit 75).`);
      const error = new Error(`SonarQube Vortex is not ready or check failed: ${err.message}`);
      error.exitCode = 75;
      throw error;
    }
  }

  async runFix({ briefPath, targetDir = this.cfg.TARGET_REPO_DIR }) {
    await this.checkVortex();

    const timeoutMs = (this.cfg.TIRION_TIMEOUT_SEC || 900) * 1000;
    
    // Construct environment for Tirion subprocess as specified: PATH and HOME, plus Vortex if enabled
    const subEnv = {
      PATH: process.env.PATH || '',
      HOME: process.env.HOME || '',
      TIRION_HOME: path.resolve('./runs/tirion-home'),
      TIRION_PROVIDER: process.env.TIRION_PROVIDER || 'google',
      TIRION_GOOGLE_API_KEY: process.env.GEMINI_API_KEY || '',
      GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
      GOOGLE_API_KEY: process.env.GEMINI_API_KEY || '',
    };

    if (this.cfg.VORTEX_ENABLED) {
      subEnv.TIRION_VORTEX_TOKEN = this.cfg.SONAR_TOKEN;
      subEnv.TIRION_VORTEX_CLOUD = 'true';
      subEnv.TIRION_VORTEX_ORGANIZATION = this.cfg.SONAR_ORG || '';
      subEnv.TIRION_VORTEX_PROJECT = this.cfg.SONAR_PROJECT_KEY || '';
    }

    const profile = createShellSubagentProfile({
      id: 'tirion-fixer',
      name: 'Tirion Coding Subagent',
      command: 'tirion',
      args: [
        '--cd', targetDir,
        '--format', 'result-json',
        '--timeout', (this.cfg.TIRION_TIMEOUT_SEC || 900).toString(),
        '--prompt', `@${briefPath}`,
      ],
      env: subEnv,
      timeoutMs,
    });

    const sandbox = new LocalSandbox({
      mode: 'local',
      root: path.resolve(targetDir),
      inheritEnv: false,
    });

    const trace = new InMemoryTraceSink();
    const task = `Fix the finding according to brief @${briefPath}`;

    logger.log('fixer', `Running Tirion subagent on target ${targetDir}...`);
    const result = await new CommandSubagentRunner().run({
      task,
      profile,
      sandbox,
      trace,
      parent: { agentId: 'night-patrol-fixer' },
    });

    logger.log('fixer', `Tirion execution completed with exitCode=${result.exitCode}, status=${result.status}`);

    let parsedResult = null;
    try {
      // Try parsing stdout as JSON or extracting result json
      const stdout = result.stdout || '';
      // Find JSON block or parse whole stdout
      const jsonMatch = stdout.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsedResult = JSON.parse(jsonMatch[0]);
      } else {
        parsedResult = JSON.parse(stdout);
      }
    } catch (e) {
      logger.log('fixer', `Could not parse structured JSON from Tirion stdout: ${e.message}`);
    }

    const outcome = result.exitCode === 75 ? 'retry_later' : (result.exitCode === 0 ? 'succeeded' : 'failed');

    return {
      exitCode: result.exitCode,
      status: result.status,
      outcome,
      stdout: result.stdout,
      stderr: result.stderr,
      parsed: parsedResult,
      finalText: parsedResult?.final_text || result.stdout || '',
      usage: parsedResult?.usage || {},
    };
  }
}

export default TirionRunner;
