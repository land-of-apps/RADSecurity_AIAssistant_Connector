# Fresh run compared with the rebuilt analysis — RAD Security MCP server

**Branch:** `appmap-fresh-run`, started from the project's code (`9b8c3ea`) · **Date:** 2026-11-21

The rebuilt analysis (`appmap-analysis` branch) found that local HTTP mode accepts requests from
any website (finding #1), that failed calls look like successes (#2), and two low findings. This
fresh run started over from the project's code and drove what it did not: the settings an
operator uses to limit the server (`RAD_SECURITY_READONLY`, `EXCLUDE_TOOLKITS`), the request
headers that adjust them (`X-Rad-Readonly`, `X-Rad-Toolkits`), and the older SSE transport.

Seven tests in `test/fresh-run.test.mjs` start the built server (`dist/index.js`) against a mock
RAD API on 127.0.0.1 with made-up keys. No RAD account, key or real data was used. Recorded with
AppMap (appmap-node 2.27.1) inside a Docker container; each HTTP request to the server is its own
recording.

**Recording config.** `src` and `dist`, as in the rebuilt analysis. The decisions happen in
unexported helpers (`toolkitFiltersForRequest`, `parseReadonly`, `parseToolkitFilters`), all
recorded by default; no config change was needed.

## Result

| Test | Result | Relation to the rebuilt findings |
| --- | --- | --- |
| `RAD_SECURITY_READONLY=true` hides write tools (control) | ✅ pass | — |
| `EXCLUDE_TOOLKITS=workflows` hides the workflow tools (control) | ✅ pass | — |
| A request header cannot switch off the operator's read-only setting | ❌ fail | **New** (N1) |
| With read-only on, a write never reaches the RAD API | ❌ fail | **New** (N1) |
| A request header cannot bring back an excluded toolkit | ❌ fail | **New** (N1) |
| Another website may not send the read-only header | ❌ fail | **Same cause as #1**, and it makes N1 reachable from a web page |
| SSE mode: a page on another website cannot open a session | ❌ fail | **Same cause as #1**, in the SSE transport |

## What the recordings show

| Recording (`fresh-evidence/`) | Recorded values |
| --- | --- |
| `readonly-env-no-header` | `toolkitFiltersForRequest → { readonly: true }`; write tools not listed |
| `readonly-header-false-list-tools` | `header('x-rad-readonly') → 'false'`, `parseReadonly → false`, `parseToolkitFilters → { readonly: true }`, then `toolkitFiltersForRequest → { readonly: false }`: the env value is read and overruled. Eight write tools listed |
| `readonly-header-false-run-workflow` | same filter result; `runWorkflow` runs with the operator's credentials |
| `run-workflow-request-at-mock-api` | the mock API receives `POST /accounts/acct-test/workflows/wf-1/runs` |
| `exclude-env-no-header` | `toolkitFiltersForRequest → { exclude: ['workflows'], readonly: undefined }` |
| `toolkits-header-overrides-exclude` | with `X-Rad-Toolkits: workflows`: `→ { include: ['workflows'], exclude: undefined }`; eleven workflow tools listed, including `run_workflow` and `delete_workflow_schedule` |
| `sse-foreign-origin` | `GET /sse` from `https://example.invalid` answered with `Access-Control-Allow-Origin: *` and the first event `endpoint … /messages?sessionId=…` |

The browser preflight test (no recording needed) received `Access-Control-Allow-Origin: *` and an
allowed-headers list that includes `x-rad-readonly`, `x-rad-toolkits` and
`x-rad-exclude-toolkits`.

## New: N1 — In local HTTP mode, any caller can lift the operator's limits

**File:** [src/index.ts:122](../src/index.ts#L122) (`toolkitFiltersForRequest`)

The README presents `RAD_SECURITY_READONLY`, `INCLUDE_TOOLKITS` and `EXCLUDE_TOOLKITS` as the way
to "control which toolkits a self-hosted server exposes". In streamable HTTP mode with the
server's own credentials (`MCP_AUTH_MODE=env`, the default), a request header wins over each of
them: `X-Rad-Readonly: false` turns writes back on, and `X-Rad-Toolkits` replaces the excluded
list. The header was designed for the hosted, multi-tenant mode, where each caller brings their
own credential and may choose to enable writes for it. In local mode the credential is the
operator's, so the header lets any caller do what the operator chose to forbid. Because of #1,
that caller can be any web page the user opens: the browser is told it may send exactly these
headers.

**Suggested severity:** medium, the same level as #1; the maintainers may judge it differently.

**Fix.** In `env` mode, let request headers only narrow what the env settings allow (they may set
read-only, never clear it; they may remove toolkits, never add them). Keep the current behaviour
for `header` mode. The failing tests above are the regression tests.

## Summary

No contradiction with the rebuilt findings. One new finding (N1): request headers can undo the
operator's read-only and toolkit settings in local HTTP mode, and a write then reaches the RAD API
with the operator's credentials. Finding #1 is wider than the streamable transport: the deprecated
SSE transport also hands a session to any website. The fix for #1 in `REPORT.md` (refuse other
origins in local HTTP mode) should cover both transports.
