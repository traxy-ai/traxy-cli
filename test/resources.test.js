import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { TraxyClient } from "../src/index.js";
import {
  RESOURCE_GROUPS,
  TOOL_ACTIONS,
  applyPositionals,
  coveredTools,
  parseResourceArgs,
  resolveResource,
} from "../src/resources.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const binPath = join(root, "bin", "traxy.js");

function cli(args) {
  return execFileSync(process.execPath, [binPath, ...args], { encoding: "utf8" });
}

// Every live traxy MCP tool verified from the user-traxy connector catalog (63 tools).
const LIVE_TOOLS = [
  "traxy_list_workspaces", "traxy_get_guide", "traxy_get_playbook", "traxy_update_playbook", "traxy_get_work_queue",
  "traxy_get_campaign_context", "traxy_build_audience", "traxy_find_leads", "traxy_list_website_visitors",
  "traxy_preview_website_visitors_setup", "traxy_enable_website_visitors", "traxy_verify_website_visitors",
  "traxy_find_posts", "traxy_add_lead", "traxy_preview_post_engagers", "traxy_qualify_linkedin_post",
  "traxy_list_post_qualified_leads", "traxy_start_agent_run", "traxy_save_lead_view", "traxy_get_lead",
  "traxy_list_lead_engagements", "traxy_read_post", "traxy_get_lead_activity", "traxy_tag_leads",
  "traxy_create_campaign_draft", "traxy_update_campaign_draft", "traxy_get_campaign_draft", "traxy_list_campaign_drafts",
  "traxy_delete_campaign_draft", "traxy_duplicate_campaign", "traxy_update_campaign_brief", "traxy_test_campaign",
  "traxy_launch_campaign", "traxy_list_campaign_leads", "traxy_add_leads_to_campaign", "traxy_set_lead_messages",
  "traxy_edit_scheduled_messages", "traxy_update_campaign_leads_to_current_steps", "traxy_skip_campaign_leads",
  "traxy_list_campaign_approvals", "traxy_rewrite_campaign_approval", "traxy_decide_campaign_approval",
  "traxy_list_inbox_conversations", "traxy_get_inbox_conversation", "traxy_reply_inbox_conversation",
  "traxy_create_photo_upload", "traxy_pause_inbox_sequence", "traxy_stop_inbox_sequence", "traxy_get_outbound_performance",
  "traxy_archive_outbound_campaign", "traxy_open_sender_connect", "traxy_list_senders", "traxy_update_senders",
  "traxy_set_outbound_play_live", "traxy_update_discovery_agent_settings", "traxy_update_slack_integration_settings",
  "traxy_update_hubspot_integration_settings", "traxy_update_outbound_heyreach", "traxy_update_heyreach_integration",
  "traxy_update_watchlist_profile", "traxy_find_tools", "traxy_call_tool", "traxy_call_changing_tool",
];

test("v1.1.0 help lists resource commands and keeps v1.0 commands", () => {
  const help = cli(["--help"]);
  assert.match(help, /traxy v1\.1\.0/);
  for (const c of ["mcp", "login", "logout", "status", "tools", "find-tools", "call", "workspaces", "leads", "lead <leadId>", "campaigns", "playbook", "posts", "performance", "senders", "queue", "visitors", "inbox"]) {
    assert.ok(help.includes(c), "missing " + c);
  }
  for (const g of ["campaigns <action>", "leads <action>", "outbound <action>", "messages <action>", "inbox <action>", "creators <action>", "signals [action]", "agent <action>", "integrations <action>"]) {
    assert.ok(help.includes(g), "missing " + g);
  }
  assert.doesNotMatch(help, /\u2014/);
  assert.doesNotMatch(help, /mcp\.traxy\.ai/);
  assert.equal(cli(["--version"]).trim(), "1.1.0");
});

test("resource --help is discoverable for every group", () => {
  for (const g of Object.keys(RESOURCE_GROUPS)) {
    const out = cli([g, "--help"]);
    assert.match(out, new RegExp("^traxy " + g + ":"));
    for (const sub of Object.keys(RESOURCE_GROUPS[g].actions)) {
      assert.ok(out.includes(sub), g + " help missing " + sub);
      const subHelp = cli([g, sub, "--help"]);
      assert.ok(subHelp.includes(TOOL_ACTIONS[RESOURCE_GROUPS[g].actions[sub]].tool), g + " " + sub);
    }
  }
  assert.match(cli(["tools", "--help"]), /traxy_find_tools/);
});

test("every live MCP tool is reachable through a first-class command", () => {
  assert.equal(LIVE_TOOLS.length, 63);
  const covered = new Set([...coveredTools(), "traxy_find_tools", "traxy_call_tool", "traxy_call_changing_tool"]);
  const missing = LIVE_TOOLS.filter((t) => !covered.has(t));
  assert.deepEqual(missing, []);
  for (const t of covered) assert.ok(LIVE_TOOLS.includes(t), "unknown tool " + t);
});

test("every live MCP tool has a TraxyClient SDK helper", async () => {
  const calls = [];
  const mockFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    if (body.method === "initialize") {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: {} }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
    calls.push(body.params);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { structuredContent: { ok: true } } }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const client = new TraxyClient({ token: "t", fetch: mockFetch });
  const snakeToCamel = (s) => s.replace(/^traxy_/, "").replace(/_([a-z])/g, (_, c) => c.toUpperCase());
  for (const tool of LIVE_TOOLS) {
    let method = snakeToCamel(tool);
    if (tool === "traxy_call_tool") method = "callNamedTool";
    if (method === "listCampaignDrafts" || typeof client[method] !== "function") {
      // fall back: find a helper whose source calls this tool
    }
    assert.equal(typeof client[method], "function", "no SDK helper for " + tool + " (" + method + ")");
    if (method === "getLead") await client.getLead("lead-1");
    else if (method === "findPosts") await client.findPosts({ authors: "leads" });
    else if (method === "callNamedTool" || method === "callChangingTool") await client[method]("traxy_list_workspaces", {});
    else await client[method]({});
    assert.equal(calls[calls.length - 1].name, tool);
  }
  await client.listCampaigns();
  assert.equal(calls[calls.length - 1].name, "traxy_list_campaign_drafts");
});

test("resource argument parsing maps flags to verified tool parameters", () => {
  const create = TOOL_ACTIONS.createCampaignDraft;
  let p = parseResourceArgs(create, ["--title", "Q1 founders", "--audience", "ALL_LEADS", "--saved-view-ids", "a,b", "--delivery-mode=HUMAN", "--cadence", "{}", "--workspace", "ws-1"]);
  assert.deepEqual(p.args, { title: "Q1 founders", audience: "ALL_LEADS", savedViewIds: ["a", "b"], deliveryMode: "HUMAN", cadence: {}, workspaceId: "ws-1" });

  p = parseResourceArgs(create, ["--input", '{"title":"from json","audience":"VIEWS"}', "--title", "override"]);
  assert.equal(p.args.title, "override");
  assert.equal(p.args.audience, "VIEWS");

  const leads = TOOL_ACTIONS.findLeads;
  p = parseResourceArgs(leads, ["--query", "VP Sales", "--topic", "outbound", "--topic", "ai", "--limit", "5", "--sort-order", "desc"]);
  assert.deepEqual(p.args, { query: "VP Sales", topics: ["outbound", "ai"], limit: 5, sortOrder: "desc" });

  const add = TOOL_ACTIONS.addLeadsToCampaign;
  p = parseResourceArgs(add, ["--draft-id", "d1", "--lead-ids", "l1,l2"]);
  assert.deepEqual(p.args, { draftId: "d1", leads: [{ leadId: "l1" }, { leadId: "l2" }] });

  const agent = TOOL_ACTIONS.startAgentRun;
  p = parseResourceArgs(agent, ["--query", "heads of growth", "--confirm-lead-usage"]);
  assert.deepEqual(p.args, { query: "heads of growth", confirmLeadUsage: true });

  const live = TOOL_ACTIONS.setOutboundPlayLive;
  p = parseResourceArgs(live, ["--campaign-id", "c1", "--enabled", "false"]);
  assert.deepEqual(p.args, { campaignId: "c1", enabled: false });
  p = parseResourceArgs(live, ["--no-enabled"]);
  assert.equal(p.args.enabled, false);

  const inbox = TOOL_ACTIONS.listInboxConversations;
  p = parseResourceArgs(inbox, ["--query", "pricing", "--view", "UNREAD"]);
  assert.deepEqual(p.args, { q: "pricing", view: "UNREAD" });

  assert.throws(() => parseResourceArgs(create, ["--nope", "1"]), /unknown option/);
  assert.throws(() => parseResourceArgs(leads, ["--limit", "abc"]), /expects a number/);

  const get = TOOL_ACTIONS.getCampaignDraft;
  p = parseResourceArgs(get, ["draft-9"]);
  assert.equal(applyPositionals(get, p.positionals, p.args).draftId, "draft-9");
  assert.throws(() => applyPositionals(get, [], {}), /missing <draftId>/);
});

test("resource resolution keeps v1.0 bare shortcuts and routes subcommands", () => {
  assert.equal(resolveResource("campaigns", []), null);
  assert.equal(resolveResource("leads", ["--limit", "5"]), null);
  assert.equal(resolveResource("inbox", ["--view", "UNREAD"]), null);
  assert.equal(resolveResource("posts", ["--topic", "list"]), null);
  assert.equal(resolveResource("campaigns", ["create"]).actionKey, "createCampaignDraft");
  assert.deepEqual(resolveResource("campaigns", ["--workspace", "w", "get", "d1"]).rest, ["--workspace", "w", "d1"]);
  assert.equal(resolveResource("leads", ["add"]).actionKey, "addLead");
  assert.equal(resolveResource("creators", ["pause"]).sub, "pause");
  assert.equal(resolveResource("agent", []).help !== undefined, true);
  assert.equal(resolveResource("audience", ["--titles", "CTO"]).actionKey, "buildAudience");
  assert.match(resolveResource("campaigns", ["--help"]).help, /Subcommands/);
  assert.match(resolveResource("campaigns", ["create", "--help"]).help, /traxy_create_campaign_draft/);
  assert.throws(() => resolveResource("messages", ["bogus"]), /unknown subcommand/);
});

test("traxy login prints the OAuth authorization URL to stdout", async () => {
  const dir = mkdtempSync(join(tmpdir(), "traxy-login-"));
  const child = spawn(process.execPath, [binPath, "login", "--no-browser", "--manual"], {
    env: { ...process.env, TRAXY_CREDENTIALS_PATH: join(dir, "credentials.json") },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let out = "";
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no auth URL on stdout: " + out)), 20000);
    child.stdout.on("data", (d) => {
      out += d.toString();
      const m = out.match(/https:\/\/api\.traxy\.ai\/api\/v1\/mcp\/oauth\/authorize\?\S+/);
      if (m) {
        clearTimeout(timer);
        resolve(m[0]);
      }
    });
    child.on("exit", () => {
      clearTimeout(timer);
      reject(new Error("login exited early: " + out));
    });
  }).finally(() => child.kill("SIGTERM"));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("code_challenge_method"), "S256");
  assert.equal(parsed.searchParams.get("resource"), "https://api.traxy.ai/api/v1/mcp");
  assert.match(parsed.searchParams.get("redirect_uri"), /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
  assert.match(out, /paste it here/);
});
