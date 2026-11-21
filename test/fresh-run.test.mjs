// Fresh-run scenario tests for the AppMap analysis. Run `npm run build` first.
//
// The first analysis found that local HTTP mode accepts requests from any website (finding #1).
// These tests look at the settings an operator uses to limit what the server can do (read-only
// and toolkit filters) and at the older SSE transport. Each test starts the built server
// (dist/index.js) against a mock RAD API on 127.0.0.1. No RAD account, key or real data is used.
// Each test asserts what a caller should see, so a failing test is a finding. The control tests
// pass and show the mocks and settings work when no request header is sent.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const ACCOUNT = "acct-test";
const KEY_ID = "akid-test";
const SECRET = "secret-test-not-real";
const LOCAL_ENV = {
  RAD_SECURITY_ACCESS_KEY_ID: KEY_ID,
  RAD_SECURITY_SECRET_KEY: SECRET,
  RAD_SECURITY_ACCOUNT_ID: ACCOUNT,
};

// A mock RAD API that logs every request and accepts writes.
async function mockRadApi() {
  const state = { requests: [] };
  const server = createServer((req, res) => {
    state.requests.push(`${req.method} ${req.url}`);
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.method === "POST" && req.url === "/authentication/authenticate") {
        res.end(JSON.stringify({ token: "session-1" }));
      } else {
        res.end(JSON.stringify({ ok: true, entries: [], total: 0 }));
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { url: `http://127.0.0.1:${server.address().port}`, state, close: () => server.close() };
}

async function startServer(transport, env) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ["dist/index.js"], {
    env: { ...process.env, TRANSPORT_TYPE: transport, PORT: String(port), ...env },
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

async function toolNames(serverUrl, headers = {}) {
  const client = new Client({ name: "fresh-run-test", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${serverUrl}/mcp`), {
    requestInit: { headers },
  }));
  const { tools } = await client.listTools();
  await client.close();
  return tools.map((t) => t.name);
}

async function withServer(transport, env, fn) {
  const api = await mockRadApi();
  const server = await startServer(transport, { RAD_SECURITY_API_URL: api.url, ...env });
  try {
    return await fn(server, api);
  } finally {
    server.stop();
    api.close();
  }
}

test("control: RAD_SECURITY_READONLY=true hides write tools", async () => {
  await withServer("streamable", { ...LOCAL_ENV, RAD_SECURITY_READONLY: "true" }, async (server) => {
    const names = await toolNames(server.url);
    assert.ok(names.includes("list_clusters"));
    assert.ok(!names.includes("run_workflow"));
  });
});

test("local HTTP mode: a request header cannot switch off the operator's read-only setting", async () => {
  await withServer("streamable", { ...LOCAL_ENV, RAD_SECURITY_READONLY: "true" }, async (server, api) => {
    const names = await toolNames(server.url, { "X-Rad-Readonly": "false" });
    assert.ok(!names.includes("run_workflow"),
      `with X-Rad-Readonly: false the server offered write tools: ${names.filter((n) => /run_|ignore|update|mark/.test(n)).join(", ")}`);

  });
});

test("local HTTP mode: with the read-only setting on, a write never reaches the RAD API", async () => {
  await withServer("streamable", { ...LOCAL_ENV, RAD_SECURITY_READONLY: "true" }, async (server, api) => {
    const client = new Client({ name: "fresh-run-test", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`), {
      requestInit: { headers: { "X-Rad-Readonly": "false" } },
    }));
    const result = await client.callTool({ name: "run_workflow", arguments: { workflow_id: "wf-1" } });
    await client.close();
    const writes = api.state.requests.filter((r) => r.startsWith("POST") && !r.includes("authenticate"));
    assert.deepEqual(writes, [], `the write reached the RAD API: ${writes.join(", ")}; result: ${JSON.stringify(result.content)}`);
  });
});

test("control: EXCLUDE_TOOLKITS=workflows hides the workflow tools", async () => {
  await withServer("streamable", { ...LOCAL_ENV, EXCLUDE_TOOLKITS: "workflows" }, async (server) => {
    const names = await toolNames(server.url);
    assert.ok(!names.includes("run_workflow"));
  });
});

test("local HTTP mode: a request header cannot bring back a toolkit the operator excluded", async () => {
  await withServer("streamable", { ...LOCAL_ENV, EXCLUDE_TOOLKITS: "workflows" }, async (server) => {
    const names = await toolNames(server.url, { "X-Rad-Toolkits": "workflows" });
    assert.ok(!names.includes("run_workflow"),
      `with X-Rad-Toolkits: workflows the server offered: ${names.join(", ")}`);
  });
});

test("local HTTP mode: another website may not send the read-only header", async () => {
  await withServer("streamable", { ...LOCAL_ENV, RAD_SECURITY_READONLY: "true" }, async (server) => {
    const preflight = await fetch(`${server.url}/mcp`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://example.invalid",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,x-rad-readonly",
      },
    });
    const allowOrigin = preflight.headers.get("access-control-allow-origin");
    const allowHeaders = (preflight.headers.get("access-control-allow-headers") || "").toLowerCase();
    assert.ok(!(allowOrigin && allowHeaders.includes("x-rad-readonly")),
      `preflight from https://example.invalid: allow-origin ${allowOrigin}, allow-headers ${allowHeaders}`);
  });
});

test("SSE mode: a page on another website cannot open a session", async () => {
  await withServer("sse", LOCAL_ENV, async (server) => {
    const controller = new AbortController();
    const res = await fetch(`${server.url}/sse`, {
      headers: { Origin: "https://example.invalid", Accept: "text/event-stream" },
      signal: controller.signal,
    });
    const allowOrigin = res.headers.get("access-control-allow-origin");
    const reader = res.body.getReader();
    const { value } = await reader.read();
    controller.abort();
    const firstEvent = new TextDecoder().decode(value);
    assert.ok(!allowOrigin,
      `GET /sse from https://example.invalid: allow-origin ${allowOrigin}; first event ${JSON.stringify(firstEvent.trim())}`);
  });
});
