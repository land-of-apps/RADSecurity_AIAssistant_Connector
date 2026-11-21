// Scenario tests written for the AppMap runtime analysis. Run `npm run build` first.
//
// Each test starts the built server (dist/index.js) the way a user would, in one of its
// transport modes, against a fake RAD API on 127.0.0.1. No RAD account, key or real data is
// used. Each test asserts what a caller should see; all four fail on this revision, and each
// failure is a finding in appmap-analysis/REPORT.md.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const ACCOUNT = "acct-test";
const KEY_ID = "akid-test";
const SECRET = "secret-test-not-real";

// A fake RAD API: counts logins and answers the cluster list.
async function fakeRadApi({ failClusters = false } = {}) {
  const state = { logins: 0, requests: [] };
  const server = createServer((req, res) => {
    state.requests.push(`${req.method} ${req.url}`);
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.method === "POST" && req.url === "/authentication/authenticate") {
        state.logins += 1;
        res.end(JSON.stringify({ token: `session-${state.logins}` }));
      } else if (req.url.startsWith(`/accounts/${ACCOUNT}/clusters`)) {
        if (failClusters) {
          res.statusCode = 500;
          res.end(JSON.stringify({ message: "upstream failure" }));
        } else {
          res.end(JSON.stringify({ entries: [{ id: "cluster-1", name: "demo" }], total: 1 }));
        }
      } else {
        res.statusCode = 404;
        res.end("{}");
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { url: `http://127.0.0.1:${server.address().port}`, state, close: () => server.close() };
}

// Start dist/index.js in an HTTP mode and wait until it says it is ready.
async function startHttpServer(env) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ["dist/index.js"], {
    env: { ...process.env, TRANSPORT_TYPE: "streamable", PORT: String(port), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  await new Promise((resolve, reject) => {
    const onData = (d) => {
      output += d;
      if (output.includes("server_ready")) resolve();
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => reject(new Error(`server exited (${code}): ${output}`)));
    setTimeout(() => reject(new Error(`server not ready: ${output}`)), 15000);
  });
  return { url: `http://127.0.0.1:${port}`, stop: () => child.kill("SIGTERM") };
}

async function stdioClient(env) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["dist/index.js"],
    env: { ...process.env, TRANSPORT_TYPE: "stdio", ...env },
    stderr: "pipe",
  });
  let log = "";
  transport.stderr?.on("data", (d) => (log += d));
  const client = new Client({ name: "scenario-test", version: "0.0.0" });
  await client.connect(transport);
  return { client, logs: () => log, close: () => client.close() };
}

test("hosted: an access-key credential authenticates once for repeated calls", async () => {
  const api = await fakeRadApi();
  const server = await startHttpServer({ MCP_AUTH_MODE: "header", RAD_SECURITY_API_URL: api.url });
  try {
    const client = new Client({ name: "scenario-test", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${KEY_ID}:${SECRET}:${ACCOUNT}` } },
    }));
    for (let i = 0; i < 3; i++) {
      await client.callTool({ name: "list_clusters", arguments: {} });
    }
    await client.close();
    // The token lasts almost four hours; three calls should need one login.
    assert.equal(api.state.logins, 1, `3 tool calls made ${api.state.logins} logins`);
  } finally {
    server.stop();
    api.close();
  }
});

test("local HTTP mode: a request from another website's page is refused", async () => {
  const api = await fakeRadApi();
  const server = await startHttpServer({
    RAD_SECURITY_API_URL: api.url,
    RAD_SECURITY_ACCESS_KEY_ID: KEY_ID,
    RAD_SECURITY_SECRET_KEY: SECRET,
    RAD_SECURITY_ACCOUNT_ID: ACCOUNT,
  });
  try {
    // What a browser sends before a page on https://example.invalid may call the server.
    const preflight = await fetch(`${server.url}/mcp`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://example.invalid",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    // The page's call itself.
    const call = await fetch(`${server.url}/mcp`, {
      method: "POST",
      headers: {
        Origin: "https://example.invalid",
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "list_clusters", arguments: {} } }),
    });
    const body = await call.text();
    // The MCP transport spec: servers MUST validate Origin and answer 403 when it is not allowed.
    assert.equal(call.status, 403,
      `preflight ${preflight.status} (allow-origin ${preflight.headers.get("access-control-allow-origin")}), ` +
      `call ${call.status}, body mentions cluster-1: ${body.includes("cluster-1")}`);
  } finally {
    server.stop();
    api.close();
  }
});

test("stdio: a tool call that fails upstream is marked as an error", async () => {
  const api = await fakeRadApi({ failClusters: true });
  const { client, close } = await stdioClient({
    RAD_SECURITY_API_URL: api.url,
    RAD_SECURITY_ACCESS_KEY_ID: KEY_ID,
    RAD_SECURITY_SECRET_KEY: SECRET,
    RAD_SECURITY_ACCOUNT_ID: ACCOUNT,
  });
  try {
    const result = await client.callTool({ name: "list_clusters", arguments: {} });
    assert.equal(result.isError, true, `isError=${result.isError}, content=${JSON.stringify(result.content)}`);
  } finally {
    await close();
    api.close();
  }
});

test("stdio: a successful tool call is logged as completed", async () => {
  const api = await fakeRadApi();
  const { client, logs, close } = await stdioClient({
    RAD_SECURITY_API_URL: api.url,
    RAD_SECURITY_ACCESS_KEY_ID: KEY_ID,
    RAD_SECURITY_SECRET_KEY: SECRET,
    RAD_SECURITY_ACCOUNT_ID: ACCOUNT,
  });
  try {
    const result = await client.callTool({ name: "list_clusters", arguments: {} });
    assert.ok(JSON.stringify(result.content).includes("cluster-1"), "the call itself should succeed");
    await new Promise((r) => setTimeout(r, 300)); // let the log line flush
    const invoked = logs().split("tool_invoked").length - 1;
    const completed = logs().split("tool_execution_completed").length - 1;
    assert.equal(completed, invoked, `${invoked} tool_invoked, ${completed} tool_execution_completed`);
  } finally {
    await close();
    api.close();
  }
});
