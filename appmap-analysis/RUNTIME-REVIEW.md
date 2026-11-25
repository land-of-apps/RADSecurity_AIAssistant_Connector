# Runtime review: RAD Security MCP server

@dividedmind: for your review. Code tested: `9b8c3ea`. Upstream's latest, `4cb46ee` (24 Nov), has an identical `src/`.

## How to read this review

**Rafał: please review this before anything goes to the company.** Each report has four sections:

1. **Runtime check.** Was each finding found or confirmed by running the code? And would it still show with the AppMap recorder switched off?
2. **Coverage.** The defect classes that runtime tools look for, and whether this analysis covered each one:
   - **IAST** (inside the app while tests run)
   - **RASP** (inside the app in production, blocking attacks)
   - **DAST** (from outside, over HTTP)
   - runtime reliability
3. **Exploitability confidence** for each issue.
4. **Questions for you.** These include the untested candidates.

**Coverage key:** **Found** = a finding came out of this class. **Clean** = a passing scenario test covers it. **Not tested** = applies to this project but was not tried (a gap). **N/A** = doesn't apply to this kind of project.

**Exploitability confidence** is how sure we are that an attacker could use the defect in a real deployment. It is separate from whether the defect is real: every finding listed here was reproduced on 25 Nov 2026.
- **High:** default setup, a clear attacker path, and the behavior doesn't depend on our mocks.
- **Medium:** real, but needs a precondition we did not verify, such as attacker position, a non-default mode or how the real tool behaves.
- **Low:** depends on behavior our mock invented, or on an attacker who would already have bigger options.

The draft disclosure for the company is next to this file: `DISCLOSURE-DRAFT.md`. Nothing has been sent.


## 1. Runtime check

| # | Finding | Runtime evidence | Found or confirmed | Without recorder | Rerun 25 Nov |
| --- | --- | --- | --- | --- | --- |
| 1 | Pages on any website can call the server in local HTTP mode (also SSE) | recorded HTTP exchange: preflight and call, headers | confirmed | yes | fails on main, passes on fix |
| N1 | A request header lifts the read-only and toolkit limits | recorded write reaching the mock RAD API | found (fresh run) | yes | same (4 tests) |
| 2 | A failed tool call looks like a success | recorded exception and result | found | yes | same |
| 3 | Every hosted call logs in again | recorded constructor and login calls | found | yes | same |
| 4 | Success never logged as completed | recorded call | found | yes | same |

**Caveat on #1.** The test plays the part of the browser: it sends a foreign `Origin` header from Node, not from a real browser. Chrome 142+ asks the user before a public site can reach localhost.

## 2. Coverage

This is an MCP server with three modes: stdio (the default, `TRANSPORT_TYPE`), local HTTP or SSE using the operator's credentials, and hosted mode with per-caller credentials.

| Class | Technique | Status |
| --- | --- | --- |
| Cross-origin access (Origin, CORS) | DAST | **Found** (#1) |
| **DNS rebinding (`Host` header check)** | DAST | **Not tested. Candidate.** Even with our `Origin` fix, a rebinding page arrives as same-origin. The MCP spec also asks local servers to validate `Host` / bind to localhost |
| **Network exposure (bind address)** | DAST | **Not tested. Candidate.** `app.listen(port)` (lines 1809, 1916) binds all interfaces. In local env mode there is no sign-in, so another machine on the same network may reach the tools with no browser involved. **This may matter more than #1** |
| Authorization limits (read-only, toolkits) | DAST, IAST | **Found** (N1) |
| Tenant isolation | IAST | **Clean** per the project's own `tenant-scope.test.mjs` (passes). Not one of our tests |
| Path injection into RAD API URLs | IAST | **Clean** per the project's own `api-path.test.mjs`. Not one of our tests |
| Secrets in logs | IAST | Not tested |
| Error propagation | Reliability | **Found** (#2) |
| Login reuse, logging | Reliability | **Found** (#3, #4) |
| Rate limiting | DAST | Not tested |

## 3. Exploitability confidence

| # | Suggested severity | Confidence | Why |
| --- | --- | --- | --- |
| 1 | Medium | **Medium** | Needs the non-default local HTTP or SSE mode, a user visiting the page, and, in current Chrome, the user clicking "Allow". Other browsers may not ask |
| N1 | Medium | **Medium** | Any caller that reaches the local server can lift the limits. With #1 that caller can be a web page; with the bind-address candidate, anyone on the network |
| 1 + N1 combined | Medium–High | **Medium** | Read **and** write through the user's RAD account. This combination is what the joint video shows |
| 2 | not security | n/a | The assistant may treat error text as data |
| 3, 4 | not security | n/a | Operational |

## 4. Questions for you

1. **Test the bind address**: call the server from another network interface. If it answers with no sign-in, it's a bigger finding than #1, and the fix is one line (`app.listen(port, "127.0.0.1")`).
2. Add a `Host`-header (DNS rebinding) test next to the `Origin` test.
3. Is one combined video for #1 + N1 the right way to show them?
