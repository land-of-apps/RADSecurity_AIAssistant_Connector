# Steps to replicate: RAD Security AI assistant connector

One section per finding in `REPORT.md`. Each gives the test that shows it, the command that runs and records just that test, the saved recording, and what to look for. Do steps 1 and 2 of `setup/SETUP.md` first (build the image, install the project). Run every command from the project folder.

The tests assert what a caller should see, so on the published code (`main`) a finding's test **fails**. On `appmap-fix` it passes; `fix-evidence/` holds that recording. Recordings land in `tmp/appmap/`.

Record every test at once:

```sh
./appmap-analysis/setup/run-node.sh . "npx appmap-node node --test test/appmap-scenarios.test.mjs"
```

## 1 · Medium · In local HTTP mode, a page on any website can call the server's tools

From the report: **File:** [src/index.ts:1820](../src/index.ts#L1820) · **Evidence:** failing test `local HTTP mode: a request from another website's page is refused`; recorded HTTP exchange ([evidence](evidence/local-http-any-website/))

- **Test:** `local HTTP mode: a request from another website's page is refused` in `test/appmap-scenarios.test.mjs`
- **Run and record just this test:**

  ```sh
  ./appmap-analysis/setup/run-node.sh . "npx appmap-node node --test --test-name-pattern=\"local HTTP mode. a request from another website.s page is refused\" test/appmap-scenarios.test.mjs"
  ```
- **Saved recording:** `evidence/local-http-any-website/`
- **After the fix:** check out `appmap-fix` and run the same command; the test passes. `FIXES.md` names the matching recording in `fix-evidence/`.
- **What to look for:** the report section above names the events and recorded values; open the recording in the AppMap extension, or print its calls with the appmap-analyze skill's `analyze.mjs tree <recording> --params`.

## 2 · Medium · A failed tool call comes back looking like a success

From the report: **File:** [src/index.ts:1652](../src/index.ts#L1652) · **Evidence:** failing test `stdio: a tool call that fails upstream is marked as an error`; recorded exception ([evidence](evidence/stdio-error-not-flagged.appmap.json))

- **Test:** `stdio: a tool call that fails upstream is marked as an error` in `test/appmap-scenarios.test.mjs`
- **Run and record just this test:**

  ```sh
  ./appmap-analysis/setup/run-node.sh . "npx appmap-node node --test --test-name-pattern=\"stdio. a tool call that fails upstream is marked as an error\" test/appmap-scenarios.test.mjs"
  ```
- **Saved recording:** `evidence/stdio-error-not-flagged.appmap.json`
- **After the fix:** check out `appmap-fix` and run the same command; the test passes. `FIXES.md` names the matching recording in `fix-evidence/`.
- **What to look for:** the report section above names the events and recorded values; open the recording in the AppMap extension, or print its calls with the appmap-analyze skill's `analyze.mjs tree <recording> --params`.

## 3 · Low · In hosted mode, every tool call logs in again —

From the report: In hosted mode, every tool call logs in again — [src/index.ts:1681](../src/index.ts#L1681) — `clientForRequest` builds a new `RadSecurityClient` from the `Authorization` header on each request, so the token it saves for almost four hours is thrown away when the request ends. Recorded: three tool calls, three new clients (`constructor` in each `POST /mcp` recording), `isTokenValid → false` each time, tokens `session-1`, `session-2`, `session-3`, and three `POST /authentication/authenticate` requests ([evidence](evidence/hosted-login-every-call/)). Each call pays a login round trip and RAD's login service sees one login per tool call. Cache tokens by credential (for example a small map keyed on a hash of the access key) with the same expiry. Regression test `hosted: an access-key credential authenticates once for repeated calls`.

- **Test:** `hosted: an access-key credential authenticates once for repeated calls` in `test/appmap-scenarios.test.mjs`
- **Run and record just this test:**

  ```sh
  ./appmap-analysis/setup/run-node.sh . "npx appmap-node node --test --test-name-pattern=\"hosted. an access.key credential authenticates once for repeated calls\" test/appmap-scenarios.test.mjs"
  ```
- **Saved recording:** `evidence/hosted-login-every-call/`
- **After the fix:** check out `appmap-fix` and run the same command; the test passes. `FIXES.md` names the matching recording in `fix-evidence/`.
- **What to look for:** the report section above names the events and recorded values; open the recording in the AppMap extension, or print its calls with the appmap-analyze skill's `analyze.mjs tree <recording> --params`.

## 4 · Low · A successful tool call is never logged as completed —

From the report: A successful tool call is never logged as completed — [src/index.ts:1636](../src/index.ts#L1636) — every tool's `case` returns from inside the `switch`, so the `tool_execution_completed` line after it never runs (`tsc --allowUnreachableCode false` reports TS7027 at line 1629, where that block starts). Recorded: `getLogContext`, called once per log line, runs once in the success run (`tool_invoked` only) and twice in the failure run (`tool_invoked`, `tool_execution_failed`) ([evidence](evidence/stdio-success-not-logged.appmap.json)). Anyone watching logs sees failures but cannot tell a success from a call that hung. Assign the result to a variable in each `case`, log, then return it. Regression test `stdio: a successful tool call is logged as completed`. ## Checks performed | Check | Result | Note | | --- | --- | --- | | Who can call the server in local HTTP mode | 🟡 → #1 | every origin a

- **Test:** `stdio: a successful tool call is logged as completed` in `test/appmap-scenarios.test.mjs`
- **Run and record just this test:**

  ```sh
  ./appmap-analysis/setup/run-node.sh . "npx appmap-node node --test --test-name-pattern=\"stdio. a successful tool call is logged as completed\" test/appmap-scenarios.test.mjs"
  ```
- **Saved recording:** `evidence/stdio-success-not-logged.appmap.json`
- **After the fix:** check out `appmap-fix` and run the same command; the test passes. `FIXES.md` names the matching recording in `fix-evidence/`.
- **What to look for:** the report section above names the events and recorded values; open the recording in the AppMap extension, or print its calls with the appmap-analyze skill's `analyze.mjs tree <recording> --params`.

## Browse the recordings

The AppMap command-line tool has a small web interface for looking through recordings: a
dashboard, the endpoints, the hotspots (where time went), and each recording's call tree.
First build each folder's index (once, and again after adding recordings); without it `query ui` stops with "query DB not found". From the project folder:

```sh
npx @appland/appmap@latest index --appmap-dir appmap-analysis/evidence && npx @appland/appmap@latest query ui --appmap-dir appmap-analysis/evidence
npx @appland/appmap@latest index --appmap-dir appmap-analysis/fix-evidence && npx @appland/appmap@latest query ui --appmap-dir appmap-analysis/fix-evidence
npx @appland/appmap@latest index --appmap-dir appmap-analysis/fresh-evidence && npx @appland/appmap@latest query ui --appmap-dir appmap-analysis/fresh-evidence
npx @appland/appmap@latest index --appmap-dir appmap-analysis/traces && npx @appland/appmap@latest query ui --appmap-dir appmap-analysis/traces
npx @appland/appmap@latest index --appmap-dir tmp/appmap && npx @appland/appmap@latest query ui --appmap-dir tmp/appmap    # anything you recorded yourself
```

`evidence/` holds the recordings behind the findings, `fix-evidence/` the same scenarios after
the fix, `fresh-evidence/` a second run, and `traces/` every recording from the last runs.

It opens in your browser. Add `--port 4000` for a fixed address, or `--no-open` when an agent
starts it for someone else. It runs only on the computer that starts it (localhost), so the
person looking has to be on that computer. To share with someone elsewhere, use the videos or
the diagram pages. From the command line, or for an agent: `appmap query tree <recording>`,
`appmap query hotspots`, and `appmap query mcp` (the same queries as tools for an AI agent). To give Claude Code those tools for an indexed folder:
`claude mcp add appmap-query -- npx -y @appland/appmap@latest query mcp --appmap-dir <folder>`.
