# Night Patrol Handover Report (2026-12-22)

> Closed 0 of 1 security issues, 0 left alone on purpose, 1 failed, 0 still waiting on SonarQube.

## 1. Overnight in One Line
Closed 0 of 1 security issues, 0 left alone on purpose, 1 failed, 0 still waiting on SonarQube.

## 2. Check These First
No pull requests pending human review.

## 3. Closed Overnight
No issues fully closed and verified overnight.

## 4. Left Alone, and Why
- **Finding**: test-redact-key (`bad/a.py:1`) — Status: `failed`
  - **Reason**: Push failed: Push failed: [REDACTED]

## 5. Patrol Log
```text
[11:37:22] [scout] HTTP GET https://sonarcloud.io/api/issues/search?projectKeys=mdsulaimaan_vulpy&types=VULNERABILITY&statuses=OPEN%2CCONFIRMED%2CREOPENED&p=1&ps=100&organization=mdsulaimaan (attempt 3/3)
[11:37:22] [scout] HTTP error on attempt 3: fetch failed
[11:37:22] [shift] Scout run failed during shift start: fetch failed
[11:37:22] [shift] Shift completed after SHIFT_HOURS
[11:37:22] [shift] HEARTBEAT counts: closed=0, skipped=0, failed=1, waiting=0, queued=0, pr_open=0
[11:37:22] [shift] shift ended cleanly
[11:37:42] [pacer] Rate limit still exceeded after 2 retries. Re-queueing finding.
[11:52:05] [shift] Generated morning report at runs/2026-12-22/morning-report.md and runs/2026-12-22/morning-report.html
[11:53:07] [scout] HTTP GET https://sonarcloud.io/api/issues/search?projectKeys=vulpy-project&types=VULNERABILITY&statuses=OPEN%2CCONFIRMED%2CREOPENED&p=1&ps=100 (attempt 1/3)
[11:53:07] [scout] HTTP GET https://sonarcloud.io/api/hotspots/search?projectKey=vulpy-project&status=TO_REVIEW&p=1&ps=100 (attempt 1/3)
[11:53:07] [pacer] rate limited, waiting 0.001 sec, try 1 of 2: Resource exhausted / rate limit exceeded
[11:53:07] [scout] HTTP GET https://sonarcloud.io/api/rules/show?key=rule%3Asql-injection (attempt 1/3)
[11:53:07] [shift] Starting processing for finding: test-push-fail-key
[11:53:07] [shift] Could not check open PRs for test-push-fail-key: getaddrinfo ENOTFOUND api.github.com
[11:53:07] [fixer] Executing git in ../vulpy: git ls-remote --heads origin patrol/test-push-fail-key
[11:53:07] [shift] triage: fix, low, Fixing finding in bad/a.py
[11:53:07] [scout] HTTP GET https://sonarcloud.io/api/rules/show?key=S1&organization=mdsulaimaan (attempt 1/3)
[11:53:07] [scout] HTTP error on attempt 1: fetch failed
[11:53:09] [scout] HTTP GET https://sonarcloud.io/api/rules/show?key=S1&organization=mdsulaimaan (attempt 2/3)
[11:53:09] [scout] HTTP error on attempt 2: fetch failed
[11:53:13] [scout] HTTP GET https://sonarcloud.io/api/rules/show?key=S1&organization=mdsulaimaan (attempt 3/3)
[11:53:13] [scout] HTTP error on attempt 3: fetch failed
[11:53:13] [scout] Failed to fetch rule description for S1: fetch failed
[11:53:13] [shift] Push failed for test-push-fail-key: Push failed: network error
[11:53:13] [shift] Starting processing for finding: test-redact-key
[11:53:13] [shift] Could not check open PRs for test-redact-key: getaddrinfo ENOTFOUND api.github.com
[11:53:13] [fixer] Executing git in ../vulpy: git ls-remote --heads origin patrol/test-redact-key
[11:53:13] [shift] triage: fix, low, Fixing finding in bad/a.py
[11:53:13] [scout] HTTP GET https://sonarcloud.io/api/rules/show?key=S1&organization=mdsulaimaan (attempt 1/3)
[11:53:13] [scout] HTTP error on attempt 1: fetch failed
[11:53:15] [scout] HTTP GET https://sonarcloud.io/api/rules/show?key=S1&organization=mdsulaimaan (attempt 2/3)
[11:53:15] [scout] HTTP error on attempt 2: fetch failed
[11:53:19] [scout] HTTP GET https://sonarcloud.io/api/rules/show?key=S1&organization=mdsulaimaan (attempt 3/3)
[11:53:19] [scout] HTTP error on attempt 3: fetch failed
[11:53:19] [scout] Failed to fetch rule description for S1: fetch failed
[11:53:19] [shift] Running git push with http.extraheader=AUTHORIZATION: basic eC1hY2Nlc3MtdG9rZW46[REDACTED]
[11:53:19] [shift] Push failed for test-redact-key: Push failed: [REDACTED]
[11:53:20] [shift] shift started
[11:53:20] [shift] shift will end at 2026-12-22T11:53:20.945Z
[11:53:20] [shift] Running scout to fetch new findings...
[11:53:20] [scout] HTTP GET https://sonarcloud.io/api/issues/search?projectKeys=mdsulaimaan_vulpy&types=VULNERABILITY&statuses=OPEN%2CCONFIRMED%2CREOPENED&p=1&ps=100&organization=mdsulaimaan (attempt 1/3)
[11:53:20] [scout] HTTP error on attempt 1: fetch failed
[11:53:22] [scout] HTTP GET https://sonarcloud.io/api/issues/search?projectKeys=mdsulaimaan_vulpy&types=VULNERABILITY&statuses=OPEN%2CCONFIRMED%2CREOPENED&p=1&ps=100&organization=mdsulaimaan (attempt 2/3)
[11:53:22] [scout] HTTP error on attempt 2: fetch failed
[11:53:26] [scout] HTTP GET https://sonarcloud.io/api/issues/search?projectKeys=mdsulaimaan_vulpy&types=VULNERABILITY&statuses=OPEN%2CCONFIRMED%2CREOPENED&p=1&ps=100&organization=mdsulaimaan (attempt 3/3)
[11:53:26] [scout] HTTP error on attempt 3: fetch failed
[11:53:26] [shift] Scout run failed during shift start: fetch failed
[11:53:26] [shift] Shift completed after SHIFT_HOURS
[11:53:26] [shift] HEARTBEAT counts: closed=0, skipped=0, failed=1, waiting=0, queued=0, pr_open=0
[11:53:26] [shift] shift ended cleanly
```

## 6. Numbers
- **Hours on Shift**: 1.59h
- **Findings Seen**: 1
- **Closed**: 0
- **Skipped**: 0
- **Failed**: 1
- **Tirion Runs**: 2
- **Model Calls**: 84
- **Rate-Limit Waits**: 7