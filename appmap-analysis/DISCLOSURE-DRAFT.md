# Confidential security report: RAD Security MCP server

**To:** RAD Security security team (contact to be confirmed)
**From:** Elizabeth Lawler, Founder, AppMap (AppLand Inc.)
**Date:** DRAFT, 25 November 2026
**Status:** Private. Not published.

## What we are asking

We found two security issues in your public MCP server (`rad-security/mcp-server`) and would like to report them privately so you can fix them first. We will follow your disclosure policy. If you don't have one, we propose 90 days, or sooner if you ship the fix sooner. The two issues are worse together than apart, so we suggest fixing both in one release. Each comes with a proposed fix and the tests that prove it.

## What we tested, and how

- **Version:** `9b8c3ea` (PR #58, tenant-scoped sessions). Your latest commit, `4cb46ee` (PR #59, 24 Nov 2026), doesn't change any file in `src/`. On 25 November we compared the two side by side, so these findings apply to your current release.
- We ran the public code on our own computers only, against a **mock** RAD API with made-up keys. No RAD account, cluster or customer data was used.
- AppMap recorded each test run: every function call, plus each request and response with its headers. Each finding rests on **a test that fails on the current code and passes with the fix**, plus the **recording**. We re-ran all the tests on 25 November 2026, and both security findings still reproduce.

## Summary

Severities are our suggestion; please judge them yourselves.

| # | Suggested severity | What could happen |
| --- | --- | --- |
| 1 | Medium | In local HTTP mode (and SSE mode), the server accepts calls from **any website's pages** and answers with the user's RAD data. Current Chrome shows a permission prompt first; other browsers may not |
| 2 | Medium | In local HTTP mode, a request header can **switch off the operator's read-only setting** and bring back toolkits the operator excluded |
| | **Together: higher** | A web page can do both: turn writes back on, then make changes through the user's RAD account. Current Chrome first asks the user to allow access to local devices; see #1 |

We also found two operational problems, listed at the end.

## The findings

### 1 · Medium · Any website can use the local server

**Where:** `src/index.ts` line 1820 (streamable HTTP, `cors({ origin: "*" })`) and line 1759 (SSE, the same setting)

**What an attacker would get.** Read access to the user's RAD Security data: clusters, findings, images and anything else the tools return. While the server runs on the user's laptop, any web page the user opens can call it, without a RAD credential of its own.

*What we tested, and what we didn't:* our test plays the part of the browser. It sends the `Origin` header a foreign page would send. It does not use a real browser. Since version 142, Chrome asks the user for permission before a public website can reach `localhost`, so in current Chrome the attack needs the user to click "Allow". Older Chrome, other browsers and embedded browsers may not ask. Either way, the server is the last line of defense: the MCP transport specification requires it to check `Origin` itself.

**What happens.** In local HTTP mode the server uses the RAD keys from its own environment. It answers the browser's permission check from a foreign page (`OPTIONS /mcp` with `Origin: https://example.invalid`) with `Access-Control-Allow-Origin: *`. The page's `POST /mcp` call then runs `clientForRequest` → `RadSecurityClient.fromEnv` → `clusters.listClusters`, and the page can read the answer. All of this is in the recording, headers included. The MCP transport specification says servers must check `Origin` and answer 403 to origins they don't allow.

**How to reproduce.** Tests `local HTTP mode: a request from another website's page is refused` and `SSE mode: a page on another website cannot open a session`.

**Why a static scan missed it.** Semgrep (`p/typescript`, `p/javascript`, `p/nodejs`, `p/security-audit`, `p/secrets`) reported nothing in this project. `origin: "*"` is common and often harmless, for example on public APIs and in hosted mode, where every request needs its own credential. What makes it dangerous here is the combination: local mode plus the server's own credentials plus a browser on the same machine. Those settings live in different places and only meet when a request runs.

**Suggested fix.** An `originGuard`: a request whose browser `Origin` is not allowed gets 403. `MCP_ALLOWED_ORIGINS` lists the allowed origins. By default, local mode allows only pages on this machine, and hosted (header) mode allows any origin, as today. Binding to `127.0.0.1` is a good addition.

**Risk of the fix.** Medium for some setups. A browser-based client served from another origin, such as a hosted inspector, stops working in local mode until its origin is added to `MCP_ALLOWED_ORIGINS`. Clients that are not browsers send no `Origin` header and are unaffected.

### 2 · Medium · A request header can lift the operator's limits

**Where:** `src/index.ts` line 122, `toolkitFiltersForRequest`

**What an attacker would get.** Write access the operator chose to switch off. Your README presents `RAD_SECURITY_READONLY`, `INCLUDE_TOOLKITS` and `EXCLUDE_TOOLKITS` as the way to control what a self-hosted server exposes. In local mode, a request header wins over each of them:
- `X-Rad-Readonly: false` turns writes back on.
- `X-Rad-Toolkits` replaces the excluded list.

These headers were designed for hosted mode, where each caller brings their own credential. In local mode the credential is the operator's, so the header lets any caller do what the operator forbade. Because of #1, that caller can be any web page: the server even tells the browser it may send exactly these headers.

**What happens.** The recordings show a request with `X-Rad-Readonly: false` reaching a write operation on the mock RAD API while `RAD_SECURITY_READONLY=true` was set, and an excluded toolkit coming back through `X-Rad-Toolkits`.

**How to reproduce.** Tests `local HTTP mode: a request header cannot switch off the operator's read-only setting`, `… with the read-only setting on, a write never reaches the RAD API`, `… a request header cannot bring back a toolkit the operator excluded`, `… another website may not send the read-only header`.

**Why a static scan missed it.** Nothing was reported. Reading a header is ordinary code. The flaw is about which setting wins in which mode, which is a question of design. The recordings show it as a write reaching the API.

**Suggested fix.** In env mode, request headers may only narrow what the env settings allow. They may turn read-only on but never off, and remove toolkits but never add them. Hosted mode keeps today's behavior.

**Risk of the fix.** Low. An env-mode deployment that relied on `X-Rad-Readonly: false` to get writes despite `RAD_SECURITY_READONLY=true` loses them. That is exactly the behavior the fix removes. Unset `RAD_SECURITY_READONLY` to allow writes.

## Other problems found (not security)

| Problem | Suggested fix | Risk of the fix |
| --- | --- | --- |
| A tool call that fails at the RAD API comes back looking like a success: no `isError: true`, so the assistant may treat the error text as data (`src/index.ts` line 1652) | Set `isError: true` on the error result | Low. This is the field MCP defines |
| In hosted mode, every tool call logs in again, throwing away a token that is valid for about four hours. RAD's login service sees one login per tool call (line 1681) | One client per credential, keyed on a SHA-256 of the `Authorization` header, at most 500 kept | Low to medium. A revoked key keeps working until its cached session expires. Clear the entry when the API answers 401 |
| A successful tool call is never logged as completed (line 1636) | Log each result, then return it | Very low |

## What we did not test

The real RAD API, the Docker image, stdio mode beyond the two tests named above, and every individual tool's behavior. Passing tests show these findings are closed, not that the server is secure.

## What we can send you

The test files, one patch per fix, the AppMap recordings before and after each fix, and a short video per finding. All of it is in a private repository. We can give your team access or send it as a file.

Elizabeth Lawler
Founder, AppMap · elizabeth@appmap.io
