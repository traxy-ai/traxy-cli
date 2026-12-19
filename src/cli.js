import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  clearCredentials,
  discoverOAuthMetadata,
  getCredentialsPath,
  loadCredentials,
  loginWithOAuth,
  resolveAccessToken,
} from "./auth.js";
import { ENDPOINTS, TraxyClient } from "./client.js";

const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

export const HELP = `traxy v${pkg.version}
Open-source CLI and TypeScript SDK for traxy, the AI GTM engine for B2B teams.

Usage:
  traxy <command> [options]

Commands:
  mcp                       Start the stdio MCP bridge to ${ENDPOINTS.default}
  login                     Sign in with OAuth 2.1 + PKCE in your browser
  logout                    Remove saved local credentials
  status                    Show auth state and verify endpoint reachability
  tools                     List all live MCP tools on your traxy server
  find-tools <query>        Search additional traxy tools by job description
  call <tool> [options]     Call any live traxy MCP tool directly

Shortcuts (mapped to verified live traxy MCP tools):
  workspaces                List accessible traxy workspaces
  leads                     Find B2B leads matching your ideal customer profile
  lead <leadId>             Get full profile and context for one lead
  campaigns                 List outbound campaign drafts
  playbook                  Read the workspace outbound playbook
  posts                     Find posts from your leads or on specific topics
  performance               Get outbound campaign performance metrics
  senders                   List connected LinkedIn and email sender accounts
  queue                     Check your workspace outbound work queue
  visitors                  List identified website visitors
  inbox                     List workspace inbox conversations

Global options:
  --url <url>               Custom remote MCP URL (default: ${ENDPOINTS.default})
  --claude                  Use the Claude MCP profile (${ENDPOINTS.claude})
  --chatgpt                 Use the ChatGPT MCP profile (${ENDPOINTS.chatgpt})
  --workspace <uuid>        Workspace ID (or set TRAXY_WORKSPACE_ID)
  --token <token>           Bearer access token (or set TRAXY_ACCESS_TOKEN / TRAXY_API_KEY)
  --json                    Print JSON output (on "call", --json '{"..."}' passes tool arguments)
  -h, --help                Show help
  -v, --version             Show version

Examples:
  npx traxy-cli mcp
  npx traxy-cli login
  npx traxy-cli workspaces
  npx traxy-cli leads --limit 10 --json
  npx traxy-cli call traxy_find_leads --json '{"limit": 5, "sort": "best"}'

Docs: https://traxy.ai/linkedin-mcp
`;

function fail(message, code = 2) {
  process.stderr.write(`traxy: ${message}\n`);
  process.exit(code);
}

function resolveProxyPath() {
  try {
    return join(dirname(require.resolve("mcp-remote/package.json")), "dist", "proxy.js");
  } catch {
    fail('could not find the "mcp-remote" dependency. Reinstall with: npm install -g traxy-cli');
  }
}

export function runMcpBridge(argv, env = process.env) {
  const passthrough = [];
  let profile = null;
  let url = null;
  let printUrl = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      process.stdout.write(`Usage: traxy mcp [--claude | --chatgpt | --url <url>] [--print-url] [mcp-remote options...]

Starts a stdio MCP bridge to the remote traxy MCP server (${ENDPOINTS.default})
using mcp-remote with OAuth 2.1 sign-in.
`);
      return 0;
    }
    if (a === "--print-url") {
      printUrl = true;
    } else if (a === "--claude" || a === "--chatgpt") {
      const p = a.slice(2);
      if (profile && profile !== p) fail("--claude and --chatgpt cannot be combined");
      profile = p;
    } else if (a === "--url") {
      url = argv[++i];
      if (!url || url.startsWith("-")) fail("--url requires a URL");
    } else if (a.startsWith("--url=")) {
      url = a.slice("--url=".length);
      if (!url) fail("--url requires a URL");
    } else {
      passthrough.push(a);
    }
  }

  const target = url ?? (env.TRAXY_MCP_URL || null) ?? (profile ? ENDPOINTS[profile] : ENDPOINTS.default);
  if (!/^https?:\/\//i.test(target)) fail(`invalid URL "${target}" (must start with https:// or http://)`);

  if (printUrl) {
    process.stdout.write(`${target}\n`);
    return 0;
  }

  const proxyPath = resolveProxyPath();
  const child = spawn(process.execPath, [proxyPath, target, ...passthrough], {
    stdio: "inherit",
    env,
  });
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => {
      if (!child.killed) child.kill(sig);
    });
  }
  child.on("error", (err) => fail(`failed to start mcp-remote: ${err.message}`, 1));
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 0);
  });
  return null;
}

export function parseOptions(argv) {
  const positionals = [];
  const opts = {
    topics: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "-v" || a === "--version") opts.version = true;
    else if (a === "--claude") opts.profile = "claude";
    else if (a === "--chatgpt") opts.profile = "chatgpt";
    else if (a === "--raw") opts.raw = true;
    else if (a === "--no-browser") opts.noBrowser = true;
    else if (a === "--any-location") opts.anyLocation = true;
    else if (a === "--json") {
      const next = argv[i + 1];
      if (next && (next.startsWith("{") || next.startsWith("["))) {
        opts.jsonArgs = next;
        i++;
      } else {
        opts.json = true;
      }
    } else if (a.startsWith("--json=")) {
      opts.jsonArgs = a.slice("--json=".length);
    } else if (a === "--input" || a === "--args") {
      opts.jsonArgs = argv[++i];
      if (!opts.jsonArgs) fail(`${a} requires a JSON string`);
    } else if (a === "--url") opts.url = argv[++i];
    else if (a.startsWith("--url=")) opts.url = a.slice("--url=".length);
    else if (a === "--workspace") opts.workspaceId = argv[++i];
    else if (a.startsWith("--workspace=")) opts.workspaceId = a.slice("--workspace=".length);
    else if (a === "--token") opts.token = argv[++i];
    else if (a.startsWith("--token=")) opts.token = a.slice("--token=".length);
    else if (a === "--limit") opts.limit = Number(argv[++i]);
    else if (a === "--days") opts.days = Number(argv[++i]);
    else if (a === "--page") opts.page = Number(argv[++i]);
    else if (a === "--query" || a === "-q") opts.query = argv[++i];
    else if (a === "--search") opts.search = argv[++i];
    else if (a === "--view") opts.view = argv[++i];
    else if (a === "--sort") opts.sort = argv[++i];
    else if (a === "--sort-order") opts.sortOrder = argv[++i];
    else if (a === "--topic") opts.topics.push(argv[++i]);
    else if (a === "--authors") opts.authors = argv[++i];
    else if (a === "--campaign") opts.campaignId = argv[++i];
    else if (a === "--group-by") opts.groupBy = argv[++i];
    else if (a === "--since") opts.since = argv[++i];
    else if (a === "--kind") opts.kind = argv[++i];
    else if (a === "--result") opts.result = argv[++i];
    else if (a === "--channel") opts.channel = argv[++i];
    else if (a === "--response") opts.response = argv[++i];
    else if (a.startsWith("-")) fail(`unknown option "${a}"`);
    else positionals.push(a);
  }
  return { positionals, opts };
}

function printOutput(data, asJson = false) {
  if (asJson || typeof data !== "string") {
    process.stdout.write(JSON.stringify(data, null, 2) + "\n");
  } else {
    process.stdout.write(data.endsWith("\n") ? data : data + "\n");
  }
}

function createClient(opts, env = process.env) {
  return new TraxyClient({
    url: opts.url,
    profile: opts.profile,
    token: opts.token,
    workspaceId: opts.workspaceId,
    clientName: "traxy-cli",
    clientVersion: pkg.version,
    env,
  });
}

export async function runCli(argv = process.argv.slice(2), env = process.env) {
  if (argv.length === 0 || argv[0] === "-h" || argv[0] === "--help") {
    process.stdout.write(HELP);
    return 0;
  }
  if (argv[0] === "-v" || argv[0] === "--version") {
    process.stdout.write(`${pkg.version}\n`);
    return 0;
  }

  const command = argv[0];
  const rest = argv.slice(1);

  if (command === "mcp") {
    return runMcpBridge(rest, env);
  }

  const { positionals, opts } = parseOptions(rest);
  if (opts.help) {
    process.stdout.write(HELP);
    return 0;
  }

  const targetUrl = opts.url || env.TRAXY_MCP_URL || (opts.profile ? ENDPOINTS[opts.profile] : ENDPOINTS.default);

  if (command === "login") {
    process.stderr.write(`Starting OAuth 2.1 sign-in for ${targetUrl}...\n`);
    const { credentialsPath } = await loginWithOAuth({
      mcpUrl: targetUrl,
      openBrowser: !opts.noBrowser,
      onAuthUrl: (authUrl) => {
        process.stderr.write(`Open this URL in your browser to sign in:\n  ${authUrl}\n`);
      },
    });
    process.stdout.write(`Signed in to traxy. Credentials saved to ${credentialsPath}\n`);
    return 0;
  }

  if (command === "logout") {
    const removed = clearCredentials(getCredentialsPath(env));
    process.stdout.write(removed ? "Removed saved traxy credentials.\n" : "No saved traxy credentials found.\n");
    return 0;
  }

  if (command === "status") {
    const credsPath = getCredentialsPath(env);
    const { accessToken, source } = await resolveAccessToken({
      token: opts.token,
      env,
      credentialsPath: credsPath,
      mcpUrl: targetUrl,
    });
    const saved = loadCredentials(credsPath);
    const meta = await discoverOAuthMetadata(targetUrl);
    const info = {
      version: pkg.version,
      endpoint: targetUrl,
      authenticated: Boolean(accessToken),
      authSource: source,
      credentialsPath: credsPath,
      expiresAt: saved?.expires_at ? new Date(saved.expires_at).toISOString() : null,
      oauthIssuer: meta.issuer || null,
      oauthAuthorizationEndpoint: meta.authorization_endpoint || null,
    };
    printOutput(info, true);
    return 0;
  }

  const client = createClient(opts, env);

  if (command === "tools") {
    const tools = await client.listTools();
    if (opts.json) {
      printOutput(tools, true);
    } else {
      for (const t of tools) {
        const firstLine = (t.description || "").split("\n")[0];
        process.stdout.write(`${t.name}\t${firstLine}\n`);
      }
      process.stderr.write(`\nTotal: ${tools.length} tools\n`);
    }
    return 0;
  }

  if (command === "find-tools") {
    const query = positionals.join(" ").trim() || opts.query;
    if (!query) fail('find-tools requires a query, e.g. traxy find-tools "update icp"');
    const res = await client.findTools({ query, ...(Number.isFinite(opts.limit) ? { limit: opts.limit } : {}) });
    printOutput(res, true);
    return 0;
  }

  if (command === "call") {
    const toolName = positionals[0];
    if (!toolName) fail('call requires a tool name, e.g. traxy call traxy_list_workspaces');
    let toolArgs = {};
    if (opts.jsonArgs) {
      try {
        toolArgs = JSON.parse(opts.jsonArgs);
      } catch (err) {
        fail(`invalid JSON arguments: ${err.message}`);
      }
    }
    const res = opts.raw ? await client.callToolRaw(toolName, toolArgs) : await client.callTool(toolName, toolArgs);
    printOutput(res, true);
    return 0;
  }

  if (command === "workspaces") {
    printOutput(await client.listWorkspaces(), true);
    return 0;
  }

  if (command === "leads") {
    const params = {};
    if (opts.query) params.query = opts.query;
    if (opts.view) params.view = opts.view;
    if (opts.sort) params.sort = opts.sort;
    if (opts.sortOrder) params.sortOrder = opts.sortOrder;
    if (Number.isFinite(opts.limit)) params.limit = opts.limit;
    if (opts.topics.length > 0) params.topics = opts.topics;
    printOutput(await client.findLeads(params), true);
    return 0;
  }

  if (command === "lead") {
    const leadId = positionals[0];
    if (!leadId) fail("lead requires a leadId UUID, e.g. traxy lead <uuid>");
    printOutput(await client.getLead(leadId, opts.workspaceId), true);
    return 0;
  }

  if (command === "campaigns") {
    printOutput(await client.listCampaigns(opts.workspaceId), true);
    return 0;
  }

  if (command === "playbook") {
    printOutput(await client.getPlaybook(opts.workspaceId), true);
    return 0;
  }

  if (command === "posts") {
    const params = { authors: opts.authors || "leads" };
    if (opts.topics.length > 0) params.topics = opts.topics;
    if (Number.isFinite(opts.days)) params.days = opts.days;
    if (Number.isFinite(opts.limit)) params.limit = opts.limit;
    if (opts.sort) params.sort = opts.sort;
    if (opts.anyLocation) params.anyLocation = true;
    printOutput(await client.findPosts(params), true);
    return 0;
  }

  if (command === "performance") {
    const params = {};
    if (opts.campaignId) params.campaignId = opts.campaignId;
    if (opts.groupBy) params.groupBy = opts.groupBy;
    printOutput(await client.getOutboundPerformance(params), true);
    return 0;
  }

  if (command === "senders") {
    printOutput(await client.listSenders(), true);
    return 0;
  }

  if (command === "queue") {
    const params = {};
    if (opts.since) params.since = opts.since;
    printOutput(await client.getWorkQueue(params), true);
    return 0;
  }

  if (command === "visitors") {
    const params = {};
    if (opts.kind) params.kind = opts.kind;
    if (opts.result) params.result = opts.result;
    if (opts.search) params.search = opts.search;
    if (Number.isFinite(opts.page)) params.page = opts.page;
    if (Number.isFinite(opts.limit)) params.limit = opts.limit;
    printOutput(await client.listWebsiteVisitors(params), true);
    return 0;
  }

  if (command === "inbox") {
    const params = {};
    if (opts.view) params.view = opts.view;
    if (opts.channel) params.channel = opts.channel;
    if (opts.response) params.response = opts.response;
    if (opts.query) params.q = opts.query;
    if (Number.isFinite(opts.limit)) params.limit = opts.limit;
    printOutput(await client.listInboxConversations(params), true);
    return 0;
  }

  fail(`unknown command "${command}". Run "traxy --help" for usage.`);
}
