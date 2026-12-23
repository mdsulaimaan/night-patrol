# Night Patrol 🌙🛡️

Night Patrol is an overnight autonomous AI agent crew running on Omega (Future AGI's agent framework) that continuously scouts, fixes, and verifies security vulnerabilities in target codebases (such as the `vulpy` fork at `../vulpy`).

## 2026-12-22 Shift Summary
During the 2026-12-22 shift (6 hours duration), Night Patrol saw 43 findings, skipped 13 (including excluded paths in `.github/workflows/` and `utils/`), and encountered 14 failures (9 were Gemini quota errors and 5 were pytest failures). No pull requests were opened during this shift; PR #1 and PR #2 in vulpy came from earlier runs, and PR #2 has since been merged by a human. Furthermore, 14 findings were never started. No issues were fully closed overnight. For full details, see [runs/2026-12-22/morning-report.md](runs/2026-12-22/morning-report.md) or visit [https://mdsulaimaan.github.io/night-patrol/](https://mdsulaimaan.github.io/night-patrol/).

---

## What Night Patrol Does
1. **Scouting & Queueing**: Periodically fetches open security findings and vulnerabilities from SonarQube Cloud, avoids duplicates in an atomic ledger, and prioritizes application code in `bad/`.
2. **Autonomous Fixing & Verification**: Iteratively prepares isolated branches, runs the `triage` agent, executes Tirion coding subagents using precise briefs, runs pytest guard rails, commits changes securely without secrets, and opens pull requests.
3. **Handover & Reporting**: Polling SonarQube quality gates and compiling friendly morning handover reports in Markdown and HTML.

---

## Architecture & Workflow

```mermaid
graph TD
    SQ[SonarQube Cloud] -->|Scout| Ledger[(Ledger)]
    Ledger -->|Queue| Triage[Triage Agent]
    Triage -->|Fix Decision| Tirion[Tirion Coding Subagent]
    Tirion -->|Code Changes| Checker[Pytest & Guard Rails Checker]
    Checker -->|Passed| Courier[GitHub Courier]
    Courier -->|Open/Reuse PR| Sonar[SonarQube PR Quality Gate]
    Sonar -->|Handover Data| Reporter[Shift Handover Reporter]
    Reporter -->| morning-report.md / .html | Human[Human Reviewer]
```

---

## Quality & Safety Verification
- **The Omega workflow in src/workflow.js saves a checkpoint after each step. npm run crash-demo shows it: kill it during the Tirion step, run it again, and it continues from there. The demo uses stand-in steps, and the overnight shift does not use this workflow yet.**
- **Omega Checkpoints & Crash-Safety**: Every progress milestone and workflow state is persistently checkpointed to disk using atomic writes (temporary file + rename). If the process crashes or is killed (the "pull-the-plug" test), the supervisor resumes exactly from the last checkpoint step without re-running completed preparation or triage steps.

---

## Setup Steps
1. Clone the repository and install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and configure your API keys and tokens:
   ```bash
   cp .env.example .env
   ```

---

## Environment Variables (`.env`)
- `GEMINI_API_KEY`: Gemini API key for model inferences and Tirion.
- `GITHUB_TOKEN`: GitHub personal access token with repo scope for managing pull requests.
- `SONAR_TOKEN`: SonarQube Cloud token for fetching findings and quality gates.
- `SONAR_ORG`: SonarQube organization key (default `mdsulaimaan`).
- `SONAR_PROJECT_KEY`: SonarQube project key (default `mdsulaimaan_night-patrol`).
- `TARGET_REPO_DIR`: Path to target repository directory (default `../vulpy`).
- `TARGET_GITHUB_REPO`: Target GitHub repository slug (e.g. `mdsulaimaan/vulpy`).
- `SHIFT_HOURS`: Duration of the overnight shift in hours (default `7`).
- `PAUSE_BETWEEN_FINDINGS_MIN`: Minutes to pause between findings (default `12`).
- `MAX_PRS_PER_NIGHT`: Maximum pull requests to open per night (default `15`).
- `SONAR_WAIT_MIN`: Minutes to wait for SonarQube analysis before timing out (default `15`).
- `VORTEX_ENABLED`: Enable SonarQube Vortex status pre-checks (`true` or `false`, default `false`).

---

## Running a Shift & Stopping
- Start the night shift supervisor:
  ```bash
  npm run shift
  ```
- Run a test shift with a short duration (e.g. 20 minutes):
  ```bash
  SHIFT_HOURS=0.33 npm run shift
  ```
- Generate morning reports on demand:
  ```bash
  npm run report -- 2026-12-22
  ```
- **Stop Button (Clean Stop)**: To end a shift cleanly at any time, create a `STOP` file in the root or run directory:
  ```bash
  touch runs/$(date +%Y-%m-%d)/STOP
  ```
  or press `Ctrl+C` for graceful saving and exit.

---

## Safety Rules
1. **No Direct Master Pushes**: The crew never pushes to `master` or `main`, never merges, and never force-pushes.
2. **Branch Isolation**: Uses exclusively dedicated branches named `patrol/<sonar-issue-key>`.
3. **PR Deduplication**: Automatically checks GitHub for existing open pull requests before touching code; if an open PR exists, it skips execution or cleans up stale remote branches safely.
4. **Guard Rails**: Local test suites and safety checks must pass before pushing any branch.

---

## Pacing & Rate Limit Handling
Night Patrol paces model calls and Tirion executions using a built-in pacer (`src/tools/pace.js`). When encountering rate limit errors (429 / resource exhausted), it retries with exponential backoff and automatically doubles the pause between findings (up to 60 minutes), returning to the normal pace upon success.

---

## AI Tools Inventory
Night Patrol leverages the following AI tools and subagent profiles (configured in `AI_TOOLS.md`):
- **Gemini Flash / Pro Models**: Fast and capable LLMs powering scout parsing, triage decisions, and prompt generation.
- **Tirion Coding Subagent (`tirion`)**: Autonomous local coding agent running within a sandboxed process to apply precise patches based on structured finding briefs.
- **Omega AgentWorkflowRunner**: The Omega workflow in src/workflow.js saves a checkpoint after each step. npm run crash-demo shows it: kill it during the Tirion step, run it again, and it continues from there. The demo uses stand-in steps, and the overnight shift does not use this workflow yet.

---

## Sample Morning Report
A sample morning handover report can be viewed at [docs/sample-morning-report.md](docs/sample-morning-report.md).
