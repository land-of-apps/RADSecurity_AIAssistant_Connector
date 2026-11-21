# AppMap Runtime Analysis — RAD Security MCP server

**Scope:** whole project at `9b8c3ea` (Merge pull request #58, tenant-scoped sessions) ·
**Date:** 2026-11-21 · **Branch:** `appmap-analysis` (recording config, scenario tests, this report)

**Method:** runtime analysis. Four scenario tests in `test/appmap-scenarios.test.mjs` were recorded
with AppMap (appmap-node 2.27.1, CLI 3.206.0), run inside a Docker container. Each test starts the
built server (`dist/index.js`) in one of its transport modes.

> ⚠️ **How this analysis works.** AppMap records every function call, argument, return value and
> HTTP request while the code runs. The existing tests (12, all passing) check helper functions;
> none starts the server. Four scenario tests were written for this analysis: each starts the real
> server, stdio or HTTP, against a fake RAD API on 127.0.0.1 that counts logins and can fail on
> purpose. **The RAD API was a test stand-in: no RAD account, key or real data was used.** Every
> test asserts what a caller should see, so a failing test is a finding. Produced with the beta
> `appmap-analyze` skill.

## What the code does

The server lets an AI assistant query RAD Security (clusters, containers, findings and more)
through MCP tools. It runs in three ways: **stdio**, started by a local assistant with the user's
keys in its environment; **local HTTP**, the same but over HTTP on the user's machine; and
**hosted** (`MCP_AUTH_MODE=header`), where each request carries its own credential. For each tool
call it logs `tool_invoked`, calls the RAD API with a token, and logs the outcome.

## Summary

| Severity | Findings | Action required |
| --- | --- | --- |
| 🔴 High | 0 | — |
| 🟡 Medium | 2 (#1, #2) | Refuse other websites in local HTTP mode; flag failed tool calls as errors |
| 🟢 Low | 2 (#3, #4) | Reuse the login token in hosted mode; log completed calls |

All four scenario tests fail; the existing 12 pass.

## Findings

### 1 · 🟡 MEDIUM — In local HTTP mode, a page on any website can call the server's tools

**File:** [src/index.ts:1820](../src/index.ts#L1820) · **Evidence:** failing test
`local HTTP mode: a request from another website's page is refused`; recorded HTTP exchange
([evidence](evidence/local-http-any-website/))

**Background.** In local HTTP mode the server listens on the user's machine and uses the RAD keys
from its own environment (`clientForRequest` → `RadSecurityClient.fromEnv`). The browser lets a
web page call it when the server's CORS headers allow that page's origin, and this server allows
every origin (`cors({ origin: "*" })`).

```
page on https://example.invalid            server on the user's machine
  OPTIONS /mcp  Origin: example.invalid  ─▶ 204  Access-Control-Allow-Origin: *   (recorded)
  POST /mcp tools/call list_clusters     ─▶ clientForRequest → fromEnv          (recorded)
                                             listClusters → RAD API
                                         ◀─ 200  Access-Control-Allow-Origin: *   (recorded)
  the page reads the cluster list
```

Recorded: the `OPTIONS /mcp` request with `Origin: https://example.invalid` answered `204` with
`Access-Control-Allow-Origin: *`; the `POST /mcp` with the same origin ran `clientForRequest`,
`RadSecurityClient.fromEnv` and `clusters.listClusters`, and answered `200` with
`Access-Control-Allow-Origin: *`. The test saw `cluster-1` in the body.

**What is right.** Hosted mode needs a credential on every request, so this does not apply there.

**What is off.** While the server runs, any website the user opens can use the user's RAD account
through it, without the user knowing. The MCP transport specification says servers **must**
validate `Origin` and answer 403 when it is not allowed.

**Fix.** In local HTTP mode, allow only the origins the user configures (none by default) and
answer 403 to others; bind to 127.0.0.1. The same `origin: "*"` is on the SSE transport
([src/index.ts:1759](../src/index.ts#L1759)). The regression test is the one above.

### 2 · 🟡 MEDIUM — A failed tool call comes back looking like a success

**File:** [src/index.ts:1652](../src/index.ts#L1652) · **Evidence:** failing test
`stdio: a tool call that fails upstream is marked as an error`; recorded exception
([evidence](evidence/stdio-error-not-flagged.appmap.json))

**Background.** When the RAD API fails, the tool handler catches the error, logs
`tool_execution_failed`, and returns `{ content: [{ text: '{"error": …}' }] }`. MCP has a flag for
this, `isError: true`, which tells the assistant the call failed; the handler does not set it.

```
$ node analyze.mjs tree <recording> --params --depth 4
…
clusters.listClusters(client=RadSecurityClient {
  RadSecurityClient#makeRequest(endpoint='/accounts/acct-test/clusters', params={ page_size: 50, page: 1 })  !! Error: HTTP error! status: 500 error: {
    RadSecurityClient#parseResponseBody(response=Response {
RadSecurityClient#getLogContext -> { account_id: 'acct-test' }   <thread 0>
```

What the assistant received (from the test): `isError=undefined`,
`content=[{"type":"text","text":"{\"error\":\"HTTP error! status: 500 …\"}"}]`. The handler is an
unnamed function, so its return value is not in the recording; it is read from the source.

**What is off.** The assistant is told the call succeeded and gets error text as its "data". It
may present the error as a finding, or carry on as if the cluster list were empty, instead of
saying RAD could not be reached.

**Fix.** Add `isError: true` to the object returned from the `catch` block. The regression test
is the one above.

### 🟢 Low

- **3** · In hosted mode, every tool call logs in again —
  [src/index.ts:1681](../src/index.ts#L1681) — `clientForRequest` builds a new
  `RadSecurityClient` from the `Authorization` header on each request, so the token it saves for
  almost four hours is thrown away when the request ends. Recorded: three tool calls, three new
  clients (`constructor` in each `POST /mcp` recording), `isTokenValid → false` each time, tokens
  `session-1`, `session-2`, `session-3`, and three `POST /authentication/authenticate`
  requests ([evidence](evidence/hosted-login-every-call/)). Each call pays a login round trip and
  RAD's login service sees one login per tool call. Cache tokens by credential (for example a
  small map keyed on a hash of the access key) with the same expiry. Regression test
  `hosted: an access-key credential authenticates once for repeated calls`.
- **4** · A successful tool call is never logged as completed —
  [src/index.ts:1636](../src/index.ts#L1636) — every tool's `case` returns from inside the
  `switch`, so the `tool_execution_completed` line after it never runs (`tsc --allowUnreachableCode false` reports TS7027 at line 1629, where
  that block starts). Recorded: `getLogContext`, called once per log line, runs once in the
  success run (`tool_invoked` only) and twice in the failure run (`tool_invoked`,
  `tool_execution_failed`) ([evidence](evidence/stdio-success-not-logged.appmap.json)). Anyone
  watching logs sees failures but cannot tell a success from a call that hung. Assign the result
  to a variable in each `case`, log, then return it. Regression test
  `stdio: a successful tool call is logged as completed`.

## Checks performed

| Check | Result | Note |
| --- | --- | --- |
| Who can call the server in local HTTP mode | 🟡 → #1 | every origin allowed |
| How failures reach the assistant | 🟡 → #2 | no `isError` flag |
| Login reuse in hosted mode | 🟢 → #3 | one login per tool call |
| Logging of each call's outcome | 🟢 → #4 | completion line unreachable |
| Existing tests | ✅ 12 pass | `plain-run.txt` |
| Recorder side effects | ✅ none | the same four tests fail with and without the recorder |

## What the recordings showed

| # | Evidence | Found by the recording, or confirmed by it |
| --- | --- | --- |
| 1 | recorded HTTP exchange, failing test | confirmed: the recorded `Access-Control-Allow-Origin: *` and the tool running for a foreign origin |
| 2 | recorded exception, failing test; return value from source | confirmed: the error is caught and returned without the flag |
| 3 | count, recorded values, failing test | found: a new client and a new login on every call |
| 4 | count, failing test | found: one log call on success, two on failure |

All four rest on a failing test; three on recorded values or counts. Two were found by the
recordings, two confirmed.

<details>
<summary><b>Analysis detail</b> — tests, tooling</summary>

### Tests written for this analysis

`test/appmap-scenarios.test.mjs`: four tests, one per finding, using the MCP SDK's own client
(`StdioClientTransport`, `StreamableHTTPClientTransport`) and `fetch` for the browser-style
requests. Run with `npm run build && node --test test/*.test.mjs`.

### About the tooling

Recorded with `npx appmap-node node --test …`; the spawned server processes inherit the recorder.
HTTP-mode servers produce one recording per request (`requests/`), stdio servers one per process
(`process/`). The `CallToolRequestSchema` handler in `newServer` is an anonymous function and is
not recorded, so finding #2's returned object comes from the source; naming the handler would put
its return value in the recording.

</details>

## How this analysis was invoked

- **Request:** rebuild the AppMap analysis of the RAD Security MCP server for the Forgepoint review.
- **Run:** `npx appmap-node node --test --test-name-pattern=<test> test/appmap-scenarios.test.mjs`,
  once per test, in `node:22-slim` with the project mounted at `/src`.
- **Plain run:** `node --test test/*.test.mjs`, output in [plain-run.txt](plain-run.txt).
