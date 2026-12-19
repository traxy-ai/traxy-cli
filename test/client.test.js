import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  TraxyClient,
  TraxyError,
  ENDPOINTS,
  createPkcePair,
  discoverOAuthMetadata,
  parseSseJsonMessages,
  unwrapToolResult,
} from "../src/index.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const binPath = join(root, "bin", "traxy.js");

test("CLI --help, --version, and mcp --print-url", () => {
  const help = execFileSync(process.execPath, [binPath, "--help"], { encoding: "utf8" });
  assert.match(help, /traxy v1\.1\.0/);
  assert.match(help, /npx traxy-ai mcp/);
  assert.doesNotMatch(help, /\u2014/);

  const ver = execFileSync(process.execPath, [binPath, "--version"], { encoding: "utf8" }).trim();
  assert.equal(ver, "1.1.0");

  const defaultUrl = execFileSync(process.execPath, [binPath, "mcp", "--print-url"], { encoding: "utf8" }).trim();
  assert.equal(defaultUrl, ENDPOINTS.default);

  const claudeUrl = execFileSync(process.execPath, [binPath, "mcp", "--claude", "--print-url"], { encoding: "utf8" }).trim();
  assert.equal(claudeUrl, ENDPOINTS.claude);
});

test("PKCE pair and SSE parser", () => {
  const pair = createPkcePair();
  assert.equal(pair.method, "S256");
  assert.ok(pair.verifier.length >= 40);
  assert.ok(pair.challenge.length >= 40);
  assert.notEqual(pair.verifier, pair.challenge);

  const sse = 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"tools":[]}}\n\n';
  const msgs = parseSseJsonMessages(sse);
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].id, 1);

  assert.deepEqual(unwrapToolResult({ content: [{ type: "text", text: '{"ok":true}' }] }), { ok: true });
});

test("TraxyClient JSON-RPC lifecycle with mocked fetch", async () => {
  const seen = [];
  const mockFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    seen.push({ method: body.method, headers: init.headers });
    if (body.method === "initialize") {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { serverInfo: { name: "traxy" } } }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Mcp-Session-Id": "sess-123" },
      });
    }
    if (body.method === "notifications/initialized") {
      return new Response(null, { status: 202 });
    }
    if (body.method === "tools/list") {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: body.id,
          result: { tools: [{ name: "traxy_list_workspaces", description: "List workspaces" }] },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (body.method === "tools/call") {
      assert.equal(body.params.name, "traxy_find_leads");
      assert.equal(body.params.arguments.workspaceId, "ws-1");
      assert.equal(body.params.arguments.limit, 5);
      const rpcPayload = JSON.stringify({
        jsonrpc: "2.0",
        id: body.id,
        result: { content: [{ type: "text", text: JSON.stringify({ leads: [] }) }] },
      });
      return new Response(`event: message\ndata: ${rpcPayload}\n\n`, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    }
    throw new Error("Unexpected method: " + body.method);
  };

  const client = new TraxyClient({ token: "test-token", workspaceId: "ws-1", fetch: mockFetch });
  const tools = await client.listTools();
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, "traxy_list_workspaces");

  const leads = await client.findLeads({ limit: 5 });
  assert.deepEqual(leads, { leads: [] });
  assert.equal(client.sessionId, "sess-123");
  assert.equal(seen[0].headers.Authorization, "Bearer test-token");
  assert.equal(seen[2].headers["Mcp-Session-Id"], "sess-123");
});

test("Live endpoint OAuth discovery and 401 handshake", async () => {
  const meta = await discoverOAuthMetadata(ENDPOINTS.default);
  assert.equal(meta.issuer, "https://api.traxy.ai");
  assert.equal(meta.authorization_endpoint, "https://api.traxy.ai/api/v1/mcp/oauth/authorize");
  assert.equal(meta.token_endpoint, "https://api.traxy.ai/api/v1/mcp/oauth/token");

  const client = new TraxyClient({ token: "invalid-token-for-smoke-test" });
  await assert.rejects(
    () => client.initialize(),
    (err) => err instanceof TraxyError && err.status === 401 && err.code === "invalid_mcp_token"
  );
});
