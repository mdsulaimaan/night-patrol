# Night Patrol Handover Report (2026-12-22)

> Closed 0 of 43 security issues, 15 left alone on purpose, 14 failed, 2 still waiting on SonarQube.

## 1. Overnight in One Line
Closed 0 of 43 security issues, 15 left alone on purpose, 14 failed, 2 still waiting on SonarQube.

## 2. Check These First
- **[AaKDPEcAglu_8UNwd87_](https://github.com/mdsulaimaan/vulpy/pull/1)** (BLOCKER severity, rule `pythonsecurity:S3649` in `bad/libuser.py:12`): Review fix for SQL Injection via unsanitized user input in libuser.login().
- **[AaKDPEacglu_8UNwd879](https://github.com/mdsulaimaan/vulpy/pull/2)** (BLOCKER severity, rule `pythonsecurity:S2083` in `bad/libapi.py:22`): Review fix for Path Traversal via JSON request body in libapi.keygen().

## 3. Closed Overnight
No issues fully closed and verified overnight.

## 4. Left Alone, and Why
- **Finding**: AaKDPEcAglu_8UNwd87_ (`bad/libuser.py:12`) — Status: `waiting`
  - **Reason**: already has PR #1
- **Finding**: AaKDPEacglu_8UNwd879 (`bad/libapi.py:22`) — Status: `waiting`
  - **Reason**: already has PR #2
- **Finding**: AaKDPEcAglu_8UNwd87- (`bad/libuser.py:25`) — Status: `skipped`
  - **Reason**: no change made
- **Finding**: AaKDPEcAglu_8UNwd88A (`bad/libuser.py:53`) — Status: `skipped`
  - **Reason**: no change made
- **Finding**: AaKDPEcQglu_8UNwd88B (`.github/workflows/ci.yml:23`) — Status: `skipped`
  - **Reason**: Skipped: path .github/workflows/ci.yml is excluded (.github/ or utils/)
- **Finding**: AaKDPEcQglu_8UNwd88C (`.github/workflows/ci.yml:23`) — Status: `skipped`
  - **Reason**: Skipped: path .github/workflows/ci.yml is excluded (.github/ or utils/)
- **Finding**: AaKDPEcQglu_8UNwd88D (`.github/workflows/ci.yml:24`) — Status: `skipped`
  - **Reason**: Skipped: path .github/workflows/ci.yml is excluded (.github/ or utils/)
- **Finding**: AaKDPEcQglu_8UNwd88E (`.github/workflows/ci.yml:24`) — Status: `skipped`
  - **Reason**: Skipped: path .github/workflows/ci.yml is excluded (.github/ or utils/)
- **Finding**: AaKDPEcQglu_8UNwd88F (`.github/workflows/ci.yml:25`) — Status: `skipped`
  - **Reason**: Skipped: path .github/workflows/ci.yml is excluded (.github/ or utils/)
- **Finding**: AaKDPEcQglu_8UNwd88G (`.github/workflows/ci.yml:25`) — Status: `skipped`
  - **Reason**: Skipped: path .github/workflows/ci.yml is excluded (.github/ or utils/)
- **Finding**: AaKDIbEPG47W3Y_QD_wJ (`bad/api_post.py:6`) — Status: `skipped`
  - **Reason**: no change made
- **Finding**: AaKDIbEoG47W3Y_QD_xC (`utils/ca-create.py:31`) — Status: `skipped`
  - **Reason**: Skipped: path utils/ca-create.py is excluded (.github/ or utils/)
- **Finding**: AaKDIbEoG47W3Y_QD_xD (`utils/ca-create.py:34`) — Status: `skipped`
  - **Reason**: Skipped: path utils/ca-create.py is excluded (.github/ or utils/)
- **Finding**: AaKDIbEoG47W3Y_QD_xG (`utils/ca-create.py:58`) — Status: `skipped`
  - **Reason**: Skipped: path utils/ca-create.py is excluded (.github/ or utils/)
- **Finding**: AaKDIbEkG47W3Y_QD_w- (`utils/ca-csr-create.py:12`) — Status: `skipped`
  - **Reason**: Skipped: path utils/ca-csr-create.py is excluded (.github/ or utils/)
- **Finding**: AaKDIbEgG47W3Y_QD_w3 (`bad/vulpy-ssl.py:29`) — Status: `failed`
  - **Reason**: Tirion execution failed
- **Finding**: AaKDIbEgG47W3Y_QD_w4 (`bad/vulpy-ssl.py:29`) — Status: `failed`
  - **Reason**: Pytest execution failed: Command failed: ../vulpy/.venv/bin/pytest
- **Finding**: AaKDIbEeG47W3Y_QD_wy (`bad/brute.py:21`) — Status: `failed`
  - **Reason**: Pytest execution failed: Command failed: ../vulpy/.venv/bin/pytest
- **Finding**: AaKDIbEeG47W3Y_QD_wz (`bad/brute.py:21`) — Status: `failed`
  - **Reason**: Tirion execution failed
- **Finding**: AaKDIbEYG47W3Y_QD_wl (`bad/libapi.py:14`) — Status: `failed`
  - **Reason**: Pytest execution failed: Command failed: ../vulpy/.venv/bin/pytest
- **Finding**: AaKDIbEYG47W3Y_QD_wm (`bad/libapi.py:16`) — Status: `failed`
  - **Reason**: Pytest execution failed: Command failed: ../vulpy/.venv/bin/pytest
- **Finding**: AaKDIbEYG47W3Y_QD_wn (`bad/libapi.py:20`) — Status: `failed`
  - **Reason**: Tirion execution failed
- **Finding**: AaKDIbEYG47W3Y_QD_wo (`bad/libapi.py:33`) — Status: `failed`
  - **Reason**: Tirion execution failed
- **Finding**: AaKDIbEgG47W3Y_QD_w0 (`bad/vulpy-ssl.py:12`) — Status: `failed`
  - **Reason**: Tirion execution failed
- **Finding**: AaKDIbEgG47W3Y_QD_w1 (`bad/vulpy-ssl.py:13`) — Status: `failed`
  - **Reason**: Tirion execution failed
- **Finding**: AaKDIbEhG47W3Y_QD_w5 (`bad/vulpy.py:15`) — Status: `failed`
  - **Reason**: Tirion execution failed
- **Finding**: AaKDIbEhG47W3Y_QD_w6 (`bad/vulpy.py:16`) — Status: `failed`
  - **Reason**: Tirion execution failed
- **Finding**: AaKDIbEhG47W3Y_QD_w7 (`bad/vulpy.py:55`) — Status: `failed`
  - **Reason**: Pytest execution failed: Command failed: ../vulpy/.venv/bin/pytest
- **Finding**: AaKDIbEgG47W3Y_QD_w2 (`bad/vulpy-ssl.py:29`) — Status: `failed`
  - **Reason**: Tirion execution failed

## 5. Patrol Log
```text
[23:44:25] [fixer] Executing git in ../vulpy: git symbolic-ref refs/remotes/origin/HEAD
[23:44:25] [fixer] Executing git in ../vulpy: git checkout -B patrol/AaKDIbEgG47W3Y_QD_w2 origin/master
[23:44:25] [shift] triage: fix, low, Fixing finding in bad/vulpy-ssl.py
[23:44:25] [scout] HTTP GET https://sonarcloud.io/api/rules/show?key=python%3AS4507&organization=mdsulaimaan (attempt 1/3)
[23:44:26] [fixer] Vortex checks are off (VORTEX_ENABLED is false).
[23:44:26] [fixer] Running Tirion subagent on target ../vulpy...
[23:45:35] [fixer] Tirion execution completed with exitCode=1, status=failed
[23:45:35] [fixer] Tirion subagent error: provider request failed: Google rejected request (RESOURCE_EXHAUSTED): You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit. Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 500, model: gemini-3.5-flash-lite, description: Generate content requests per day limit exceeded on Free Tier. See https://aistudio.google.com/docs/rate-limits. Please retry in 8h14m25.86390213s. · wait for Google's daily reset or ask Google for more quota
[23:45:35] [shift] Tirion failed for AaKDIbEgG47W3Y_QD_w2
[23:45:35] [shift] Finding AaKDIbEgG47W3Y_QD_w2 failed, skipped, or waiting. Moving to next finding.
[23:45:35] [shift] Pausing for 12 minutes before next finding.
[23:57:36] [shift] Skipping finding AaKDPEcQglu_8UNwd88B in excluded path: .github/workflows/ci.yml
[23:57:36] [shift] Finding AaKDPEcQglu_8UNwd88B failed, skipped, or waiting. Moving to next finding.
[23:57:36] [shift] Pausing for 12 minutes before next finding.
[00:09:37] [shift] HEARTBEAT counts: closed=0, skipped=4, failed=14, waiting=0, queued=23, pr_open=0
[00:09:37] [shift] Skipping finding AaKDPEcQglu_8UNwd88C in excluded path: .github/workflows/ci.yml
[00:09:37] [shift] Finding AaKDPEcQglu_8UNwd88C failed, skipped, or waiting. Moving to next finding.
[00:09:37] [shift] Pausing for 12 minutes before next finding.
[00:21:37] [shift] Skipping finding AaKDPEcQglu_8UNwd88D in excluded path: .github/workflows/ci.yml
[00:21:37] [shift] Finding AaKDPEcQglu_8UNwd88D failed, skipped, or waiting. Moving to next finding.
[00:21:37] [shift] Pausing for 12 minutes before next finding.
[00:33:38] [shift] HEARTBEAT counts: closed=0, skipped=6, failed=14, waiting=0, queued=21, pr_open=0
[00:33:38] [shift] Skipping finding AaKDPEcQglu_8UNwd88E in excluded path: .github/workflows/ci.yml
[00:33:38] [shift] Finding AaKDPEcQglu_8UNwd88E failed, skipped, or waiting. Moving to next finding.
[00:33:38] [shift] Pausing for 12 minutes before next finding.
[00:45:39] [shift] Skipping finding AaKDPEcQglu_8UNwd88F in excluded path: .github/workflows/ci.yml
[00:45:39] [shift] Finding AaKDPEcQglu_8UNwd88F failed, skipped, or waiting. Moving to next finding.
[00:45:39] [shift] Pausing for 12 minutes before next finding.
[00:57:40] [shift] HEARTBEAT counts: closed=0, skipped=8, failed=14, waiting=0, queued=19, pr_open=0
[00:57:40] [shift] Skipping finding AaKDPEcQglu_8UNwd88G in excluded path: .github/workflows/ci.yml
[00:57:40] [shift] Finding AaKDPEcQglu_8UNwd88G failed, skipped, or waiting. Moving to next finding.
[00:57:40] [shift] Pausing for 12 minutes before next finding.
[01:09:41] [shift] Skipping finding AaKDIbEoG47W3Y_QD_xC in excluded path: utils/ca-create.py
[01:09:41] [shift] Finding AaKDIbEoG47W3Y_QD_xC failed, skipped, or waiting. Moving to next finding.
[01:09:41] [shift] Pausing for 12 minutes before next finding.
[01:21:41] [shift] HEARTBEAT counts: closed=0, skipped=10, failed=14, waiting=0, queued=17, pr_open=0
[01:21:41] [shift] Skipping finding AaKDIbEoG47W3Y_QD_xD in excluded path: utils/ca-create.py
[01:21:41] [shift] Finding AaKDIbEoG47W3Y_QD_xD failed, skipped, or waiting. Moving to next finding.
[01:21:41] [shift] Pausing for 12 minutes before next finding.
[01:33:42] [shift] Skipping finding AaKDIbEoG47W3Y_QD_xG in excluded path: utils/ca-create.py
[01:33:42] [shift] Finding AaKDIbEoG47W3Y_QD_xG failed, skipped, or waiting. Moving to next finding.
[01:33:42] [shift] Pausing for 12 minutes before next finding.
[01:45:43] [shift] HEARTBEAT counts: closed=0, skipped=12, failed=14, waiting=0, queued=15, pr_open=0
[01:45:43] [shift] Skipping finding AaKDIbEkG47W3Y_QD_w- in excluded path: utils/ca-csr-create.py
[01:45:43] [shift] Finding AaKDIbEkG47W3Y_QD_w- failed, skipped, or waiting. Moving to next finding.
[01:45:43] [shift] Pausing for 12 minutes before next finding.
[01:48:51] [shift] Shift stopped or time expired during pause.
[01:48:51] [shift] HEARTBEAT counts: closed=0, skipped=13, failed=14, waiting=0, queued=14, pr_open=0
[01:48:51] [shift] shift ended cleanly
[01:48:51] [shift] Generated morning report at runs/2026-12-22/morning-report.md and runs/2026-12-22/morning-report.html
```

## 6. Numbers
- **Hours on Shift**: 6h
- **Findings Seen**: 43
- **Closed**: 0
- **Skipped**: 13
- **Failed**: 14
- **Tirion Runs**: 17
- **Model Calls**: 154
- **Rate-Limit Waits**: 0