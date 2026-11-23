# Fixes for the AppMap findings — RAD Security MCP server

**Branch:** `appmap-fix` (built on `appmap-analysis` and `appmap-fresh-run`) · **Date:** 2026-11-21

Each finding in `REPORT.md` and `FRESH-RUN.md` has a fix on this branch. The finding's failing test
now passes, and the AppMap recording of that test was made again to show the new flow. To accept
a fix, merge the commit that makes it (or the whole branch); to decline one, leave it out.

Tests: `npm test` — all 23 pass (scenario, fresh-run and existing). They use a mock RAD API on
127.0.0.1 with made-up keys; no RAD account or live service is used.

| # | Finding | Fix | Where | Test that now passes |
| --- | --- | --- | --- | --- |
| 1 | In local HTTP mode a page on any website can call the tools | `originGuard`: a browser `Origin` that is not allowed gets 403. `MCP_ALLOWED_ORIGINS` lists allowed origins; by default local mode allows only pages on this machine, hosted (header) mode allows any as before | `src/index.ts` | `local HTTP mode: a request from another website's page is refused`, `… another website may not send the read-only header` |
| 1b | The SSE transport too (fresh run) | The same check (SSE always uses env credentials) | `src/index.ts` | `SSE mode: a page on another website cannot open a session` |
| 2 | A failed tool call looks like a success | `isError: true` on the error result | `src/index.ts` | `stdio: a tool call that fails upstream is marked as an error` |
| 3 | Every tool call logs in again (hosted) | One client per credential (SHA-256 of the `Authorization` header; at most 500) | `src/index.ts` `clientForRequest` | `hosted: an access-key credential authenticates once for repeated calls` |
| 4 | A successful call is never logged as completed | Each case's result is logged, then returned | `src/index.ts` | `stdio: a successful tool call is logged as completed` |
| N1 | Request headers lift the operator's read-only and toolkit limits (fresh run) | In env mode, `X-Rad-Readonly` cannot clear `RAD_SECURITY_READONLY=true`, and toolkit headers can only narrow the env filters | `src/index.ts` `toolkitFiltersForRequest` | the four `local HTTP mode: … header …` fresh-run tests |

## Risk analysis

| Fix | What could go wrong | How likely | Mitigation |
| --- | --- | --- | --- |
| 1, 1b | A browser-based client served from another origin (for example a hosted inspector) stops working in local mode | Medium for those setups | Add its origin to `MCP_ALLOWED_ORIGINS`; clients that are not browsers send no `Origin` and are unaffected |
| 2 | An assistant or client that treated every result as data now sees an error flag | Low; this is the MCP-defined field | — |
| 3 | A revoked or rotated credential keeps working until its cached session token expires (up to about four hours) | Low to medium | Lower the cache lifetime, or clear the entry when the RAD API answers 401; the key is a hash, so no secret is kept as a map key |
| 4 | None expected | Very low | — |
| N1 | An env-mode deployment that relied on `X-Rad-Readonly: false` to enable writes despite `RAD_SECURITY_READONLY=true` loses writes | Low; that is the behaviour the fix removes | Unset `RAD_SECURITY_READONLY` (tenant-scoped sessions stay read-only by default) or set it to false |

## Before and after, as AppMap recorded it

Each fix's before graph, code change and after graph are side by side in
[`before-after/BEFORE-AFTER.md`](before-after/BEFORE-AFTER.md).
