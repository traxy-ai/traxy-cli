# traxy

Open-source CLI and TypeScript SDK for [traxy](https://traxy.ai), the AI GTM engine for B2B teams.

traxy helps B2B teams find people who match their ideal customer profile, research relevant posts and website visitors, and run LinkedIn and email outbound campaigns where every message requires user approval and opt-outs are handled automatically.

This package gives developers and AI agents a lightweight, open-source edge over the hosted traxy MCP server (`https://api.traxy.ai/api/v1/mcp`):

- **Stdio MCP launcher**: run `npx traxy-cli mcp` in Claude Desktop, Cursor, Windsurf, Cline, or Codex.
- **Agent-friendly CLI**: call any of the 60+ live traxy MCP tools from your terminal with `--json` output.
- **TypeScript SDK**: import `TraxyClient` in Node.js (>= 18) with full type definitions and OAuth 2.1 + PKCE support.

## Quickstart

### 1. Connect an MCP client (Claude, Cursor, Windsurf, Cline, Codex)

```bash
npx traxy-cli mcp
```

Example MCP client config:

```json
{
  "mcpServers": {
    "traxy": {
      "command": "npx",
      "args": ["-y", "traxy-cli", "mcp"]
    }
  }
}
```

If you prefer the dedicated MCP-only launcher package, you can also use [traxy-mcp](https://www.npmjs.com/package/traxy-mcp) (`npx -y traxy-mcp`), listed in the Official MCP Registry as `ai.traxy/traxy`.

### 2. Use the CLI

Install globally or run with `npx`:

```bash
npm install -g traxy-cli
```

Sign in with OAuth 2.1 + PKCE in your browser (credentials are stored locally with `0600` permissions at `~/.config/traxy/credentials.json`, and refresh tokens rotate automatically):

```bash
traxy login
```

You can also pass a Bearer access token via environment variable (`TRAXY_ACCESS_TOKEN` or `TRAXY_API_KEY`) or `--token`:

```bash
export TRAXY_ACCESS_TOKEN="your-oauth-access-token"
traxy status
```

Run verified live traxy commands from your terminal:

```bash
# List accessible workspaces
traxy workspaces

# Find B2B leads matching your ideal customer profile
traxy leads --limit 10 --sort best --json

# Inspect one lead by UUID
traxy lead <lead-uuid>

# List outbound campaign drafts and workspace playbook
traxy campaigns
traxy playbook

# Find posts from your leads or about specific topics
traxy posts --authors leads --days 7 --limit 10
traxy posts --authors anyone --topic "founder-led sales" --limit 10

# Check outbound performance, senders, work queue, visitors, and inbox
traxy performance
traxy senders
traxy queue
traxy visitors --limit 10
traxy inbox --view UNREAD --limit 10

# List every live tool on the traxy MCP server
traxy tools

# Call any of the 60+ live traxy MCP tools directly
traxy call traxy_find_leads --json '{"limit": 5, "sort": "best"}'
```

### 3. Use the TypeScript / Node.js SDK

```bash
npm install traxy-cli
```

```ts
import { TraxyClient } from "traxy-cli";

const traxy = new TraxyClient({
  // Optional: falls back to TRAXY_ACCESS_TOKEN, TRAXY_API_KEY, or ~/.config/traxy/credentials.json
  token: process.env.TRAXY_ACCESS_TOKEN,
  workspaceId: process.env.TRAXY_WORKSPACE_ID,
});

// List workspaces
const workspaces = await traxy.listWorkspaces();

// Find leads matching your ideal customer profile
const leads = await traxy.findLeads({
  limit: 10,
  sort: "best",
});

// List all 60+ live MCP tools
const tools = await traxy.listTools();

// Call any live MCP tool by name
const performance = await traxy.callTool("traxy_get_outbound_performance", {});
```

## CLI reference

| Command | Live MCP tool / behavior |
| --- | --- |
| `traxy mcp [--claude \| --chatgpt \| --url <url>]` | Starts the stdio MCP bridge to `https://api.traxy.ai/api/v1/mcp` via `mcp-remote` |
| `traxy login [--no-browser]` | OAuth 2.1 + PKCE browser sign-in via Dynamic Client Registration |
| `traxy logout` | Removes saved local credentials |
| `traxy status` | Prints auth state and verifies live OAuth metadata discovery |
| `traxy tools [--json]` | Calls `tools/list` on the live traxy MCP server |
| `traxy find-tools <query>` | Calls `traxy_find_tools` to discover additional tools |
| `traxy call <tool> [--json '{...}']` | Calls any live traxy MCP tool directly |
| `traxy workspaces` | Calls `traxy_list_workspaces` |
| `traxy leads [options]` | Calls `traxy_find_leads` |
| `traxy lead <leadId>` | Calls `traxy_get_lead` |
| `traxy campaigns` | Calls `traxy_list_campaign_drafts` |
| `traxy playbook` | Calls `traxy_get_playbook` |
| `traxy posts [options]` | Calls `traxy_find_posts` |
| `traxy performance [options]` | Calls `traxy_get_outbound_performance` |
| `traxy senders` | Calls `traxy_list_senders` |
| `traxy queue [--since <iso>]` | Calls `traxy_get_work_queue` |
| `traxy visitors [options]` | Calls `traxy_list_website_visitors` |
| `traxy inbox [options]` | Calls `traxy_list_inbox_conversations` |

## Authentication

The hosted traxy MCP server at `https://api.traxy.ai/api/v1/mcp` uses OAuth 2.1 with PKCE (`S256`) and Bearer tokens:

- **Interactive CLI login**: run `traxy login` to complete browser OAuth sign-in.
- **MCP clients**: run `npx traxy-cli mcp` and `mcp-remote` handles OAuth sign-in automatically.
- **Environment variable**: set `TRAXY_ACCESS_TOKEN` (or `TRAXY_API_KEY`) to a valid OAuth Bearer token.
- **Default workspace**: set `TRAXY_WORKSPACE_ID` or pass `--workspace <uuid>`.

## Links

- Documentation: [traxy.ai/linkedin-mcp](https://traxy.ai/linkedin-mcp)
- Remote MCP endpoint: `https://api.traxy.ai/api/v1/mcp`
- Official MCP Registry ID: `ai.traxy/traxy`
- npm package: [npmjs.com/package/traxy-cli](https://www.npmjs.com/package/traxy-cli)
- GitHub repository: [github.com/traxy-ai/traxy-cli](https://github.com/traxy-ai/traxy-cli)
- Dedicated MCP launcher package: [npmjs.com/package/traxy-mcp](https://www.npmjs.com/package/traxy-mcp)

## License

MIT
