# Night Patrol — Project Rules & AGENTS.md

Welcome to **Night Patrol**, an overnight autonomous AI agent crew running on Omega (Future AGI's agent framework) that patches security issues in a target repository (the `vulpy` fork at `../vulpy`).

## Project Overview
- **Crew Workflow**: SonarQube Cloud finds issues $\rightarrow$ Triage agent decides what's safe to fix $\rightarrow$ Tirion writes fix and closing test $\rightarrow$ Crew runs tests, opens one PR per issue, and waits for SonarQube confirmation $\rightarrow$ Morning handover report.

## Hard Rules
1. **Node.js & Module System**: Node.js 22.18+, ES modules, plain JavaScript with JSDoc types (no TypeScript build step).
2. **Omega Packages**: Import from `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory`. Never install packages from the `@omega` npm scope.
3. **Secrets**: Secrets come exclusively from `.env` (`GEMINI_API_KEY`, `GITHUB_TOKEN`, `SONAR_TOKEN`, and settings). Never print, log, or commit a secret. Provide `.env.example` with every variable and a comment.
4. **Git Safety**: The crew never pushes to the target's main, never merges, never force-pushes, and uses only branches named `patrol/<sonar-issue-key>`.
5. **Atomic State & Idempotency**: Every piece of progress is saved to disk with atomic writes (temp file + rename), so killing the process loses at most the step in flight. Every external action (branch, push, PR) must be safe to repeat.
6. **Logging**: Logs go to `runs/<YYYY-MM-DD>/` with a timestamp on every line.
7. **Code Simplicity**: Keep code simple, well-commented, and explain each file in two or three plain sentences (tailored for learning).
8. **SonarQube Checks**: Once connected, every change must pass its checks. For now, skip those checks and don't try to connect it. Our main branch must pass the SonarQube quality gate on GitHub.
9. **Testing & Commits**: After each finished step: run tests, then make a git commit with a clear message.
