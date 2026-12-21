# traxy

Open-source CLI and TypeScript SDK for [traxy](https://traxy.ai), the MCP-first AI GTM engine for B2B teams.

traxy helps B2B teams find people who match their ideal customer profile, research relevant posts and website visitors, and run LinkedIn and email outbound campaigns where every message requires user approval and opt-outs are handled automatically.

This package gives developers and AI agents a lightweight, open-source edge over the hosted traxy MCP server (`https://api.traxy.ai/api/v1/mcp`):

- **Stdio MCP launcher**: run `npx traxy-ai mcp` in Claude Desktop, Cursor, Windsurf, Cline, or Codex.
- **Agent-friendly CLI**: call any of the 60+ live traxy MCP tools from your terminal with `--json` output.
- **Full MCP parity (v1.1.0)**: first-class commands such as `traxy campaigns create`, `traxy leads find`, `traxy agent start`, and `traxy inbox reply` cover every live traxy MCP tool, so you can run any GTM workflow from the terminal without memorizing tool names.
- **Local mode (v1.2.0)**: a free, MIT-licensed, offline outbound toolkit (`traxy init`, `traxy local score`, `traxy local lint`, `traxy local queue`) that works on your own CSV and JSON files with no account.
- **TypeScript SDK**: import `TraxyClient` in Node.js (>= 18) with full type definitions and OAuth 2.1 + PKCE support.

## Local mode vs traxy Cloud

traxy-ai has two parts. Local mode is a real standalone toolkit that runs on your own files with no account. traxy Cloud is the hosted service behind the remote MCP endpoint.

| | Local mode (v1.2) | traxy Cloud |
| --- | --- | --- |
| Cost and license | Free, MIT-licensed, open source | traxy account, sign in with `traxy login` |
| Network | Runs offline | Calls `https://api.traxy.ai/api/v1/mcp` |
| Account | None required | Required |
| What it does | `traxy init`, `traxy local score`, `traxy local lint`, `traxy local queue` and `traxy local review`, the SDK helpers `parseIcp`, `scoreLeads`, `lintDrafts`, and `LocalQueue`, and the agent recipes in [`examples/`](examples/) | Live B2B lead discovery, creator and intent signals, AI message generation, managed LinkedIn and email sending, opt-out handling, and the reply inbox |
| Data | Files you already have (CSV or JSON) | traxy's hosted data and connected sender accounts |
| Logic | Deterministic rules you control in `icp.yaml` and your suppression list | Hosted traxy product logic |
| Sending | Never sends anything | Sends only through campaigns with user approval |

Local mode never uploads your files. The only bridge is `traxy local push`, which is a dry run unless you pass `--confirm`.

## Local mode quickstart (no account)

```bash
# Create a local workspace with icp.yaml, sample leads, drafts, a queue, and a suppression list
npx traxy-ai init --dir outbound
cd outbound

# Score, filter, normalize, and dedupe your leads against icp.yaml
npx traxy-ai local score leads.csv
npx traxy-ai local score leads.csv --out scored.csv --min-score 70

# Check drafts you or your own agent wrote
npx traxy-ai local lint drafts.json

# Queue qualified leads, review them, and export the approved ones
npx traxy-ai local queue add scored.csv
npx traxy-ai local review
npx traxy-ai local queue export --out approved.csv

# Optional bridge to traxy Cloud (dry run first)
npx traxy-ai login
npx traxy-ai local push
npx traxy-ai local push --confirm
```

### Local commands

| Command | What it does |
| --- | --- |
| `traxy init [--dir <path>] [--force]` | Scaffolds `icp.yaml`, `leads.csv`, `drafts.json`, `queue.json`, `suppression.txt`, and a `.gitignore` |
| `traxy local score <leads.csv\|json> [--icp icp.yaml] [--out <file>] [--min-score <n>] [--suppression <file>] [--all] [--json]` | Deterministic ICP scoring from your `icp.yaml`: title include and exclude keywords, company size range, industry, location, domain and company exclusions, and suppression list. Normalizes LinkedIn URLs and emails, removes duplicates, and writes a transparent `icp_score`, `icp_status`, and `icp_reasons` for every lead |
| `traxy local lint <drafts.json\|csv> [--channel linkedin-note\|linkedin-dm\|email] [--suppression <file>] [--json]` | Structural draft checks: channel length limits (300 characters for LinkedIn connection notes), unresolved `{{variables}}` or `[placeholders]`, common spam trigger phrases, identical drafts and repeated openers, suppression matches, missing email subjects, and drafts that mention neither the lead's first name nor company. Exits 1 if any draft fails |
| `traxy local queue <add\|list\|approve\|reject\|reopen\|edit\|export\|review>` | Local approval queue stored in `queue.json` (plain JSON, no native dependencies). `export` writes approved items to CSV or JSON |
| `traxy local review` | Same queue. With no action it reviews pending items interactively in a terminal, and lists them when run by an agent or in CI. Use `approve <id>` and `reject <id>` for non-interactive decisions |
| `traxy local push [--confirm] [--list-name <name>]` | Adds approved queue items to traxy Cloud as leads by LinkedIn profile URL (calls `traxy_add_lead`). Dry run without `--confirm`. Sends nothing |

`icp.yaml` is a plain rules file:

```yaml
titles:
  include: [founder, ceo, head of growth]
  exclude: [intern, student]
company_size:
  min: 11
  max: 500
industries:
  include: [software, saas]
locations:
  include: [united states, canada]
exclude_domains: [competitor.example]
min_score: 60
```

### SDK helpers for local mode

```js
import { parseIcp, scoreLeads, lintDrafts, LocalQueue } from "traxy-ai";

const icp = parseIcp(icpYamlText);
const scored = scoreLeads(leads, { icp, minScore: 70 });
const lint = lintDrafts(drafts, { channel: "linkedin-note" });

const queue = new LocalQueue("queue.json").load();
queue.addRows(scored.leads);
queue.setStatus([1, 2], "approved");
queue.save();
queue.export("approved.csv");
```

### Agent recipes

- [`examples/local-outbound-pipeline.mjs`](examples/local-outbound-pipeline.mjs): scaffold, score, lint, queue, approve, and export, end to end on sample data.
- [`examples/openai-agents-sdk.mjs`](examples/openai-agents-sdk.mjs): expose local mode as tools for the OpenAI Agents SDK or any tool-calling agent.
- [`examples/claude-code-workflow.md`](examples/claude-code-workflow.md): step-by-step workflow for Claude Code, Cursor, and Codex.

## Quickstart

### 1. Connect an MCP client (Claude, Cursor, Windsurf, Cline, Codex)

```bash
npx traxy-ai mcp
```

Example MCP client config:

```json
{
  "mcpServers": {
    "traxy": {
      "command": "npx",
      "args": ["-y", "traxy-ai", "mcp"]
    }
  }
}
```

If you prefer the dedicated MCP-only launcher package, you can also use [traxy-mcp](https://www.npmjs.com/package/traxy-mcp) (`npx -y traxy-mcp`), listed in the Official MCP Registry as `ai.traxy/traxy`.

### 2. Use the CLI

Install globally or run with `npx`:

```bash
npm install -g traxy-ai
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

### 3. Create campaigns, find leads, and run outbound from the CLI

traxy is MCP-first: everything the traxy MCP server can do, the CLI can do too.

```bash
# Create an outbound campaign draft
traxy campaigns create --title "Founders engaging with outbound posts" --audience VIEWS --saved-view-ids <view-uuid>

# Fill in the draft: steps, senders, and delivery mode
traxy campaigns update <draft-uuid> --cadence '{}' --sender-names "Your Sender" --delivery-mode HUMAN

# Test the messages, then launch
traxy campaigns test <draft-uuid> --count 3
traxy campaigns launch <draft-uuid>

# Find leads that match your ideal customer profile
traxy leads find --query "VP Sales" --sort best --limit 10
traxy leads build-audience --titles "Head of Growth,VP Marketing" --signals warm --save-as-view '{"name":"Growth leaders"}'

# Add leads to the campaign
traxy campaigns add-leads --draft-id <draft-uuid> --lead-ids <lead-uuid-1>,<lead-uuid-2>

# Run the discovery agent to find new leads (confirm lead capacity usage)
traxy agent start --query "heads of growth at B2B SaaS" --confirm-lead-usage

# Review and approve messages waiting for approval
traxy approvals list
traxy approvals approve <approval-id> --expected-revision 1

# Read and answer replies in the inbox
traxy inbox list --view UNRESPONDED
traxy inbox reply <conversation-id> --channel LINKEDIN --sender-account-id <sender-id> --body "Thanks, happy to share more." --confirm-send

# See every action for a resource
traxy campaigns --help
traxy leads --help
```

Every subcommand accepts `--input '<json>'` with the full tool arguments, and `--workspace <uuid>` to pick a workspace. Run `traxy tools` to list every live tool and `traxy call <tool> --json '{...}'` to call any tool directly.

### Request leads without signing in

Ask for stored leads for a website with no account or API key:

```bash
npx -y traxy-ai leads request acme.com
```

The command sends a keyless customer API request, waits for it to finish, and prints each lead's name, title, company, ICP match, signal topic, and LinkedIn activity link. Set `TRAXY_API_KEY` or pass `--api-key` for a keyed request. Use `--anonymous` to ignore a configured key, `--max-leads`, `--depth auto|fast`, and `--callback-url` to set request fields. `--agent` prints the final request data as one JSON object and `--dry-run` prints the request without sending it. The command times out after 10 minutes by default. Use `--timeout 30s` to change it.

### 4. Use the TypeScript / Node.js SDK

```bash
npm install traxy-ai
```

```ts
import { TraxyClient } from "traxy-ai";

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

// v1.1.0: typed helpers for every live MCP tool
const draft = await traxy.createCampaignDraft({ title: "Founders engaging with outbound posts" });
const audience = await traxy.buildAudience({ titles: ["Head of Growth"] });
await traxy.addLeadsToCampaign({ draftId: draft.draftId, leads: [{ leadId: "<lead-uuid>" }] });
await traxy.launchCampaign({ draftId: draft.draftId });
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

### Resource commands (v1.1.0)

Run `traxy <resource> --help` for all actions, and `traxy <resource> <action> --help` for the options of one action. All v1.0 shortcuts above keep working unchanged.

| Resource | Actions | Live MCP tools |
| --- | --- | --- |
| `traxy campaigns` | `list`, `create`, `update`, `get`, `delete`, `duplicate`, `brief`, `test`, `launch`, `leads`, `add-leads`, `set-messages`, `edit-scheduled`, `update-steps`, `skip-leads`, `approvals`, `approve`, `skip`, `decide-approval`, `rewrite-approval`, `archive`, `performance`, `set-live`, `context` | `traxy_list_campaign_drafts`, `traxy_create_campaign_draft`, `traxy_update_campaign_draft`, `traxy_get_campaign_draft`, `traxy_delete_campaign_draft`, `traxy_duplicate_campaign`, `traxy_update_campaign_brief`, `traxy_test_campaign`, `traxy_launch_campaign`, `traxy_list_campaign_leads`, `traxy_add_leads_to_campaign`, `traxy_set_lead_messages`, `traxy_edit_scheduled_messages`, `traxy_update_campaign_leads_to_current_steps`, `traxy_skip_campaign_leads`, `traxy_list_campaign_approvals`, `traxy_decide_campaign_approval`, `traxy_rewrite_campaign_approval`, `traxy_archive_outbound_campaign`, `traxy_get_outbound_performance`, `traxy_set_outbound_play_live`, `traxy_get_campaign_context` |
| `traxy leads` | `find`, `get`, `add`, `tag`, `engagements`, `activity`, `save-view`, `build-audience`, `context`, `from-post` | `traxy_find_leads`, `traxy_get_lead`, `traxy_add_lead`, `traxy_tag_leads`, `traxy_list_lead_engagements`, `traxy_get_lead_activity`, `traxy_save_lead_view`, `traxy_build_audience`, `traxy_get_campaign_context`, `traxy_list_post_qualified_leads` |
| `traxy outbound` | `performance`, `queue`, `guide`, `approvals`, `approve`, `skip`, `rewrite-approval`, `launch`, `archive`, `set-live`, `heyreach` | `traxy_get_outbound_performance`, `traxy_get_work_queue`, `traxy_get_guide`, `traxy_list_campaign_approvals`, `traxy_decide_campaign_approval`, `traxy_rewrite_campaign_approval`, `traxy_launch_campaign`, `traxy_archive_outbound_campaign`, `traxy_set_outbound_play_live`, `traxy_update_outbound_heyreach` |
| `traxy messages`, `traxy approvals` | `set`, `edit-scheduled`, `approvals`, `approve`, `skip`, `decide`, `rewrite`, `test` | `traxy_set_lead_messages`, `traxy_edit_scheduled_messages`, `traxy_list_campaign_approvals`, `traxy_decide_campaign_approval`, `traxy_rewrite_campaign_approval`, `traxy_test_campaign` |
| `traxy inbox` | `list`, `get`, `reply`, `pause`, `stop`, `photo-upload` | `traxy_list_inbox_conversations`, `traxy_get_inbox_conversation`, `traxy_reply_inbox_conversation`, `traxy_pause_inbox_sequence`, `traxy_stop_inbox_sequence`, `traxy_create_photo_upload` |
| `traxy playbook`, `traxy guide` | `get`, `update`; guide topics | `traxy_get_playbook`, `traxy_update_playbook`, `traxy_get_guide` |
| `traxy senders` | `list`, `update`, `connect` | `traxy_list_senders`, `traxy_update_senders`, `traxy_open_sender_connect` |
| `traxy creators`, `traxy watchlist` | `update`, `pause`, `resume` | `traxy_update_watchlist_profile` |
| `traxy signals`, `traxy posts` | `posts`, `read-post`, `preview-engagers`, `qualify-post`, `post-leads`, `agent-run`, `agent-settings`, `activity`, `engagements` | `traxy_find_posts`, `traxy_read_post`, `traxy_preview_post_engagers`, `traxy_qualify_linkedin_post`, `traxy_list_post_qualified_leads`, `traxy_start_agent_run`, `traxy_update_discovery_agent_settings`, `traxy_get_lead_activity`, `traxy_list_lead_engagements` |
| `traxy agent` | `start`, `settings` | `traxy_start_agent_run`, `traxy_update_discovery_agent_settings` |
| `traxy audience` | `build`, `context` | `traxy_build_audience`, `traxy_get_campaign_context` |
| `traxy visitors` | `list`, `preview-setup`, `enable`, `verify` | `traxy_list_website_visitors`, `traxy_preview_website_visitors_setup`, `traxy_enable_website_visitors`, `traxy_verify_website_visitors` |
| `traxy workspaces`, `traxy queue`, `traxy performance` | `list`, `get` | `traxy_list_workspaces`, `traxy_get_work_queue`, `traxy_get_outbound_performance` |
| `traxy integrations` | `slack`, `hubspot`, `heyreach` | `traxy_update_slack_integration_settings`, `traxy_update_hubspot_integration_settings`, `traxy_update_heyreach_integration` |
| `traxy tools` | `list`, `find`, `call`, `call-changing` | `tools/list`, `traxy_find_tools`, `traxy_call_tool`, `traxy_call_changing_tool` |

## Authentication

The hosted traxy MCP server at `https://api.traxy.ai/api/v1/mcp` uses OAuth 2.1 with PKCE (`S256`) and Bearer tokens:

- **Interactive CLI login**: run `traxy login` to complete browser OAuth sign-in.
- **MCP clients**: run `npx traxy-ai mcp` and `mcp-remote` handles OAuth sign-in automatically.
- **Environment variable**: set `TRAXY_ACCESS_TOKEN` (or `TRAXY_API_KEY`) to a valid OAuth Bearer token.
- **Default workspace**: set `TRAXY_WORKSPACE_ID` or pass `--workspace <uuid>`.

## Links

- Documentation: [traxy.ai/linkedin-mcp](https://traxy.ai/linkedin-mcp)
- Remote MCP endpoint: `https://api.traxy.ai/api/v1/mcp`
- Official MCP Registry ID: `ai.traxy/traxy`
- npm package: [npmjs.com/package/traxy-ai](https://www.npmjs.com/package/traxy-ai)
- GitHub repository: [github.com/traxy-ai/traxy-cli](https://github.com/traxy-ai/traxy-cli)
- Dedicated MCP launcher package: [npmjs.com/package/traxy-mcp](https://www.npmjs.com/package/traxy-mcp)

## License

MIT
