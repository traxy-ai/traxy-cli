import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const binPath = join(root, "bin", "traxy.js");

async function stubServer(handler) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = { method: req.method, url: req.url, headers: req.headers, body: body ? JSON.parse(body) : null };
    requests.push(request);
    await handler(request, res, requests);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function run(serverUrl, args, extraEnv = {}) {
  const env = { ...process.env, TRAXY_API_URL: serverUrl, TRAXY_LEADS_REQUEST_INITIAL_DELAY_MS: "1", TRAXY_LEADS_REQUEST_POLL_INTERVAL_MS: "1", ...extraEnv };
  if (!Object.hasOwn(extraEnv, "TRAXY_API_KEY")) delete env.TRAXY_API_KEY;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [binPath, ...args], { env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (status, signal) => resolve({ status, signal, stdout, stderr }));
  });
}

function json(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

test("agent-lead-api.CLI.1 prints stored leads and nextStep after polling", async () => {
  const server = await stubServer((request, res) => {
    if (request.method === "POST") return json(res, 202, { data: { id: "req-1" } });
    return json(res, 200, {
      data: {
        id: "req-1",
        status: "completed",
        leads: [{ name: "Ada Lovelace", title: "Founder", company: { name: "Analytical Engines" }, icpMatchPercent: 92, signal: { topic: "AI", }, activity: { link: "https://linkedin.com/activity/1" } }],
        nextStep: "Use an API key for more leads.",
      },
    });
  });
  try {
    const result = await run(server.url, ["leads", "request", "acme.com"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Ada Lovelace/);
    assert.match(result.stdout, /Founder/);
    assert.match(result.stdout, /Analytical Engines/);
    assert.match(result.stdout, /92/);
    assert.match(result.stdout, /AI/);
    assert.match(result.stdout, /linkedin.com\/activity\/1/);
    assert.match(result.stdout, /Use an API key/);
    assert.equal(server.requests[0].headers.authorization, undefined);
  } finally {
    await server.close();
  }
});

test("agent-lead-api.CLI.2 sends Bearer keys and --anonymous removes them", async () => {
  const server = await stubServer((request, res) => {
    if (request.method === "POST") return json(res, 202, { data: { id: `req-${server.requests.length}` } });
    return json(res, 200, { data: { id: request.url.split("/").at(-1), status: "completed", leads: [] } });
  });
  try {
    const keyed = await run(server.url, ["leads", "request", "acme.com"], { TRAXY_API_KEY: "key-123" });
    assert.equal(keyed.status, 0);
    assert.equal(server.requests[0].headers.authorization, "Bearer key-123");
    const anonymous = await run(server.url, ["leads", "request", "acme.com", "--anonymous"], { TRAXY_API_KEY: "key-123" });
    assert.equal(anonymous.status, 0);
    assert.equal(server.requests[2].headers.authorization, undefined);
  } finally {
    await server.close();
  }
});

test("agent-lead-api.CLI.3 maps options, prints agent JSON, and dry-run sends nothing", async () => {
  const server = await stubServer((request, res) => {
    if (request.method === "POST") return json(res, 202, { data: { id: "req-3" } });
    return json(res, 200, { data: { id: "req-3", status: "completed", leads: [{ name: "Grace Hopper" }] } });
  });
  try {
    const agent = await run(server.url, ["leads", "request", "acme.com", "--max-leads", "4", "--depth", "fast", "--callback-url", "https://example.test/hook", "--agent"]);
    assert.equal(agent.status, 0);
    assert.deepEqual(JSON.parse(agent.stdout), { id: "req-3", status: "completed", leads: [{ name: "Grace Hopper" }] });
    assert.deepEqual(server.requests[0].body, { website: "acme.com", maxLeads: 4, depth: "fast", callbackUrl: "https://example.test/hook" });
    const before = server.requests.length;
    const dry = await run(server.url, ["leads", "request", "acme.com", "--api-key", "secret", "--dry-run"]);
    assert.equal(dry.status, 0);
    assert.equal(server.requests.length, before);
    const printed = JSON.parse(dry.stdout);
    assert.equal(printed.method, "POST");
    assert.equal(printed.headers.Authorization, "Bearer ****");
  } finally {
    await server.close();
  }
});

test("agent-lead-api.CLI.4 exits 2 on timeout with request id and known leads", async () => {
  const server = await stubServer((request, res) => json(res, 202, { data: { id: "req-timeout", leads: [{ name: "Known Lead" }] } }));
  try {
    const result = await run(server.url, ["leads", "request", "acme.com", "--timeout", "1ms"], { TRAXY_LEADS_REQUEST_INITIAL_DELAY_MS: "25" });
    assert.equal(result.status, 2);
    assert.match(result.stdout, /Known Lead/);
    assert.match(result.stdout, /req-timeout/);
    assert.equal(server.requests.length, 1);
  } finally {
    await server.close();
  }
});

test("agent-lead-api.CLI.5 prints refusal message and signupUrl with exit 1", async () => {
  const server = await stubServer((request, res) => json(res, 401, { error: { code: "invalid_api_key", message: "An API key is required", signupUrl: "https://docs.traxy.ai/agents.md" } }));
  try {
    const result = await run(server.url, ["leads", "request", "acme.com"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /An API key is required/);
    assert.match(result.stderr, /https:\/\/docs\.traxy\.ai\/agents\.md/);
  } finally {
    await server.close();
  }
});

test("agent-lead-api.CLI.6 uses only the customer API and stores nothing", async () => {
  const server = await stubServer((request, res) => {
    if (request.method === "POST") return json(res, 202, { data: { id: "req-6" } });
    return json(res, 200, { data: { id: "req-6", status: "partial", leads: [] } });
  });
  try {
    const result = await run(server.url, ["leads", "request", "acme.com", "--max-leads", "1", "--depth", "fast"]);
    assert.equal(result.status, 0);
    assert.deepEqual(server.requests.map((request) => request.method), ["POST", "GET"]);
  } finally {
    await server.close();
  }
});
