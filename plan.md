# Build Plan: Foundations

1. **`src/config.js`**:
   - Uses `dotenv` to load environment variables.
   - Defines required config values: `GEMINI_API_KEY`, `GITHUB_TOKEN`, `SONAR_TOKEN`.
   - Defines optional settings with defaults:
     - `TARGET_REPO_DIR` (default: `../vulpy`)
     - `TARGET_GITHUB_REPO` (default: `''`)
     - `SONAR_ORG` (default: `''`)
     - `SONAR_PROJECT_KEY` (default: `''`)
     - `SONAR_REGION` (default: `eu`)
     - `PATROL_MODEL` (default: `gemini-2.5-flash`)
     - `SHIFT_HOURS` (default: `7`)
     - `PAUSE_BETWEEN_FINDINGS_MIN` (default: `12`)
     - `MAX_PRS_PER_NIGHT` (default: `15`)
     - `MAX_FILES_PER_FIX` (default: `3`)
     - `MAX_LINES_PER_FIX` (default: `80`)
     - `TIRION_TIMEOUT_SEC` (default: `900`)
   - Validates required values and prints a friendly error naming any missing ones without printing their values, exiting with process.exit(1).
   - Also update `.env.example` to include all these variables.

2. **`src/log.js`**:
   - Logs events to `runs/<date>/night-shift.log` (human-readable) and `runs/<date>/events.jsonl` (JSON lines).
   - Every line includes an ISO timestamp and an agent name (`scout`, `triage`, `fixer`, `checker`, `courier`, `reporter`, `system`).
   - Automatically creates the `runs/<date>/` directory if it does not exist.

3. **`src/ledger.js`**:
   - Manages the crew's memory at `runs/<date>/state/ledger.json`.
   - Uses atomic writes (write to `.tmp` file then rename) to ensure half-written files never break the ledger.
   - Tracks findings with fields: `key`, `rule`, `severity`, `file`, `line`, `message`, `status`, `reason`, `branch`, `prUrl`, `attempts`, `timestamps`.
   - Helpers:
     - `addFindings(newFindings)`: adds findings without duplicates (by key).
     - `getNextQueued()`: returns the next queued finding.
     - `updateFinding(key, updates)`: updates a finding's status/fields.
     - `getSummary()`: returns counts by status.

4. **`test/`**:
   - `test/config.test.js`: tests configuration loading and missing-variable validation.
   - `test/ledger.test.js`: tests ledger deduplication, status updates, summary counts, and atomic writes (simulating corruption prevention).
   - Run using Node.js built-in test runner (`node --test`).
