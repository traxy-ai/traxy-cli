import { DEFAULT_MCP_URL, resolveAccessToken } from "./auth.js";

export const ENDPOINTS = {
  default: "https://api.traxy.ai/api/v1/mcp",
  claude: "https://api.traxy.ai/api/v1/mcp/claude",
  chatgpt: "https://api.traxy.ai/api/v1/mcp/chatgpt",
};

const PROTOCOL_VERSION = "2025-03-26";

export class TraxyError extends Error {
  constructor(message, { status, code, data } = {}) {
    super(message);
    this.name = "TraxyError";
    this.status = status ?? null;
    this.code = code ?? null;
    this.data = data ?? null;
  }
}

export function parseSseJsonMessages(text) {
  const messages = [];
  const blocks = text.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const dataLines = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    const payload = dataLines.join("\n").trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      messages.push(JSON.parse(payload));
    } catch {
      // Ignore non-JSON SSE comments or keepalives.
    }
  }
  return messages;
}

export function unwrapToolResult(result) {
  if (!result || typeof result !== "object") return result;
  if (result.structuredContent !== undefined) return result.structuredContent;
  const content = Array.isArray(result.content) ? result.content : null;
  if (!content || content.length === 0) return result;
  if (content.length === 1 && content[0]?.type === "text" && typeof content[0].text === "string") {
    try {
      return JSON.parse(content[0].text);
    } catch {
      return content[0].text;
    }
  }
  return result;
}

export class TraxyClient {
  constructor(options = {}) {
    const {
      url,
      profile,
      token,
      apiKey,
      workspaceId,
      credentialsPath,
      clientName = "traxy-sdk",
      clientVersion = "1.1.0",
      fetch: fetchImpl = globalThis.fetch,
      env = process.env,
    } = options;

    this.url = url || env.TRAXY_MCP_URL || (profile && ENDPOINTS[profile]) || DEFAULT_MCP_URL;
    this.explicitToken = token || apiKey || null;
    this.defaultWorkspaceId = workspaceId || env.TRAXY_WORKSPACE_ID || null;
    this.credentialsPath = credentialsPath;
    this.clientName = clientName;
    this.clientVersion = clientVersion;
    this.fetch = fetchImpl;
    this.env = env;

    this.sessionId = null;
    this.initialized = false;
    this.serverInfo = null;
    this._nextId = 1;
  }

  async _getAuthHeaders() {
    const { accessToken } = await resolveAccessToken({
      token: this.explicitToken,
      env: this.env,
      credentialsPath: this.credentialsPath,
      mcpUrl: this.url,
      fetchImpl: this.fetch,
    });
    if (!accessToken) {
      throw new TraxyError(
        'Not authenticated. Run "traxy login" or set TRAXY_ACCESS_TOKEN (or TRAXY_API_KEY).',
        { status: 401, code: "not_authenticated" }
      );
    }
    return { Authorization: `Bearer ${accessToken}` };
  }

  async _rpc(method, params, { isNotification = false } = {}) {
    const authHeaders = await this._getAuthHeaders();
    const id = isNotification ? undefined : this._nextId++;
    const payload = isNotification
      ? { jsonrpc: "2.0", method, ...(params !== undefined ? { params } : {}) }
      : { jsonrpc: "2.0", id, method, ...(params !== undefined ? { params } : {}) };

    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...authHeaders,
    };
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId;

    const res = await this.fetch(this.url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const newSessionId = res.headers.get("mcp-session-id");
    if (newSessionId) this.sessionId = newSessionId;

    if (isNotification && (res.status === 202 || res.status === 204 || res.ok)) {
      return null;
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const rawText = await res.text();

    if (!res.ok) {
      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // Not JSON.
      }
      const msg = parsed?.error?.message || parsed?.message || rawText || `HTTP ${res.status}`;
      const code = parsed?.error?.code || parsed?.errorCode || `http_${res.status}`;
      throw new TraxyError(msg, { status: res.status, code, data: parsed });
    }

    let message = null;
    if (contentType.includes("text/event-stream")) {
      const messages = parseSseJsonMessages(rawText);
      message = messages.find((m) => m.id === id) || messages[messages.length - 1] || null;
    } else if (rawText.trim()) {
      message = JSON.parse(rawText);
    }

    if (!message) {
      throw new TraxyError("Empty response from traxy MCP server.", { status: res.status, code: "empty_response" });
    }
    if (message.error) {
      throw new TraxyError(message.error.message || "MCP JSON-RPC error", {
        status: res.status,
        code: message.error.code,
        data: message.error.data,
      });
    }
    return message.result;
  }

  async initialize() {
    if (this.initialized) return this.serverInfo;
    const result = await this._rpc("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: this.clientName, version: this.clientVersion },
    });
    this.serverInfo = result;
    this.initialized = true;
    await this._rpc("notifications/initialized", {}, { isNotification: true }).catch(() => null);
    return result;
  }

  async listTools() {
    await this.initialize();
    const tools = [];
    let cursor = undefined;
    for (let page = 0; page < 20; page++) {
      const res = await this._rpc("tools/list", cursor ? { cursor } : {});
      if (Array.isArray(res?.tools)) tools.push(...res.tools);
      if (!res?.nextCursor) break;
      cursor = res.nextCursor;
    }
    return tools;
  }

  async callToolRaw(name, args = {}) {
    await this.initialize();
    const mergedArgs = { ...args };
    if (this.defaultWorkspaceId && mergedArgs.workspaceId === undefined && name !== "traxy_list_workspaces") {
      mergedArgs.workspaceId = this.defaultWorkspaceId;
    }
    const result = await this._rpc("tools/call", { name, arguments: mergedArgs });
    if (result?.isError) {
      const text = Array.isArray(result.content)
        ? result.content.map((c) => c.text || "").join("\n").trim()
        : "Tool call failed";
      throw new TraxyError(text || `Tool "${name}" returned an error.`, { code: "tool_error", data: result });
    }
    return result;
  }

  async callTool(name, args = {}) {
    const raw = await this.callToolRaw(name, args);
    return unwrapToolResult(raw);
  }

  // High-level typed helpers mapped to verified live traxy MCP tools.

  listWorkspaces() {
    return this.callTool("traxy_list_workspaces", {});
  }

  findLeads(params = {}) {
    return this.callTool("traxy_find_leads", params);
  }

  getLead(leadId, workspaceId) {
    return this.callTool("traxy_get_lead", { leadId, ...(workspaceId ? { workspaceId } : {}) });
  }

  listCampaigns(workspaceId) {
    return this.callTool("traxy_list_campaign_drafts", workspaceId ? { workspaceId } : {});
  }

  getPlaybook(workspaceId) {
    return this.callTool("traxy_get_playbook", workspaceId ? { workspaceId } : {});
  }

  findPosts(params) {
    return this.callTool("traxy_find_posts", params);
  }

  getOutboundPerformance(params = {}) {
    return this.callTool("traxy_get_outbound_performance", params);
  }

  listSenders(params = {}) {
    return this.callTool("traxy_list_senders", params);
  }

  getWorkQueue(params = {}) {
    return this.callTool("traxy_get_work_queue", params);
  }

  listWebsiteVisitors(params = {}) {
    return this.callTool("traxy_list_website_visitors", params);
  }

  listInboxConversations(params = {}) {
    return this.callTool("traxy_list_inbox_conversations", params);
  }

  findTools(params = {}) {
    return this.callTool("traxy_find_tools", params);
  }

  // v1.1.0: typed helpers for every live traxy MCP tool (full MCP parity).

  /** Calls live MCP tool traxy_get_guide. */
  getGuide(params = {}) {
    return this.callTool("traxy_get_guide", params);
  }

  /** Calls live MCP tool traxy_update_playbook. */
  updatePlaybook(params = {}) {
    return this.callTool("traxy_update_playbook", params);
  }

  /** Calls live MCP tool traxy_get_campaign_context. */
  getCampaignContext(params = {}) {
    return this.callTool("traxy_get_campaign_context", params);
  }

  /** Calls live MCP tool traxy_build_audience. */
  buildAudience(params = {}) {
    return this.callTool("traxy_build_audience", params);
  }

  /** Calls live MCP tool traxy_add_lead. */
  addLead(params = {}) {
    return this.callTool("traxy_add_lead", params);
  }

  /** Calls live MCP tool traxy_save_lead_view. */
  saveLeadView(params = {}) {
    return this.callTool("traxy_save_lead_view", params);
  }

  /** Calls live MCP tool traxy_list_lead_engagements. */
  listLeadEngagements(params = {}) {
    return this.callTool("traxy_list_lead_engagements", params);
  }

  /** Calls live MCP tool traxy_get_lead_activity. */
  getLeadActivity(params = {}) {
    return this.callTool("traxy_get_lead_activity", params);
  }

  /** Calls live MCP tool traxy_tag_leads. */
  tagLeads(params = {}) {
    return this.callTool("traxy_tag_leads", params);
  }

  /** Calls live MCP tool traxy_read_post. */
  readPost(params = {}) {
    return this.callTool("traxy_read_post", params);
  }

  /** Calls live MCP tool traxy_preview_post_engagers. */
  previewPostEngagers(params = {}) {
    return this.callTool("traxy_preview_post_engagers", params);
  }

  /** Calls live MCP tool traxy_qualify_linkedin_post. */
  qualifyLinkedinPost(params = {}) {
    return this.callTool("traxy_qualify_linkedin_post", params);
  }

  /** Calls live MCP tool traxy_list_post_qualified_leads. */
  listPostQualifiedLeads(params = {}) {
    return this.callTool("traxy_list_post_qualified_leads", params);
  }

  /** Calls live MCP tool traxy_start_agent_run. */
  startAgentRun(params = {}) {
    return this.callTool("traxy_start_agent_run", params);
  }

  /** Calls live MCP tool traxy_update_discovery_agent_settings. */
  updateDiscoveryAgentSettings(params = {}) {
    return this.callTool("traxy_update_discovery_agent_settings", params);
  }

  /** Calls live MCP tool traxy_update_watchlist_profile. */
  updateWatchlistProfile(params = {}) {
    return this.callTool("traxy_update_watchlist_profile", params);
  }

  /** Calls live MCP tool traxy_preview_website_visitors_setup. */
  previewWebsiteVisitorsSetup(params = {}) {
    return this.callTool("traxy_preview_website_visitors_setup", params);
  }

  /** Calls live MCP tool traxy_enable_website_visitors. */
  enableWebsiteVisitors(params = {}) {
    return this.callTool("traxy_enable_website_visitors", params);
  }

  /** Calls live MCP tool traxy_verify_website_visitors. */
  verifyWebsiteVisitors(params = {}) {
    return this.callTool("traxy_verify_website_visitors", params);
  }

  /** Calls live MCP tool traxy_create_campaign_draft. */
  createCampaignDraft(params = {}) {
    return this.callTool("traxy_create_campaign_draft", params);
  }

  /** Calls live MCP tool traxy_update_campaign_draft. */
  updateCampaignDraft(params = {}) {
    return this.callTool("traxy_update_campaign_draft", params);
  }

  /** Calls live MCP tool traxy_get_campaign_draft. */
  getCampaignDraft(params = {}) {
    return this.callTool("traxy_get_campaign_draft", params);
  }

  /** Calls live MCP tool traxy_list_campaign_drafts. */
  listCampaignDrafts(params = {}) {
    return this.callTool("traxy_list_campaign_drafts", params);
  }

  /** Calls live MCP tool traxy_delete_campaign_draft. */
  deleteCampaignDraft(params = {}) {
    return this.callTool("traxy_delete_campaign_draft", params);
  }

  /** Calls live MCP tool traxy_duplicate_campaign. */
  duplicateCampaign(params = {}) {
    return this.callTool("traxy_duplicate_campaign", params);
  }

  /** Calls live MCP tool traxy_update_campaign_brief. */
  updateCampaignBrief(params = {}) {
    return this.callTool("traxy_update_campaign_brief", params);
  }

  /** Calls live MCP tool traxy_test_campaign. */
  testCampaign(params = {}) {
    return this.callTool("traxy_test_campaign", params);
  }

  /** Calls live MCP tool traxy_launch_campaign. */
  launchCampaign(params = {}) {
    return this.callTool("traxy_launch_campaign", params);
  }

  /** Calls live MCP tool traxy_list_campaign_leads. */
  listCampaignLeads(params = {}) {
    return this.callTool("traxy_list_campaign_leads", params);
  }

  /** Calls live MCP tool traxy_add_leads_to_campaign. */
  addLeadsToCampaign(params = {}) {
    return this.callTool("traxy_add_leads_to_campaign", params);
  }

  /** Calls live MCP tool traxy_set_lead_messages. */
  setLeadMessages(params = {}) {
    return this.callTool("traxy_set_lead_messages", params);
  }

  /** Calls live MCP tool traxy_edit_scheduled_messages. */
  editScheduledMessages(params = {}) {
    return this.callTool("traxy_edit_scheduled_messages", params);
  }

  /** Calls live MCP tool traxy_update_campaign_leads_to_current_steps. */
  updateCampaignLeadsToCurrentSteps(params = {}) {
    return this.callTool("traxy_update_campaign_leads_to_current_steps", params);
  }

  /** Calls live MCP tool traxy_skip_campaign_leads. */
  skipCampaignLeads(params = {}) {
    return this.callTool("traxy_skip_campaign_leads", params);
  }

  /** Calls live MCP tool traxy_list_campaign_approvals. */
  listCampaignApprovals(params = {}) {
    return this.callTool("traxy_list_campaign_approvals", params);
  }

  /** Calls live MCP tool traxy_rewrite_campaign_approval. */
  rewriteCampaignApproval(params = {}) {
    return this.callTool("traxy_rewrite_campaign_approval", params);
  }

  /** Calls live MCP tool traxy_decide_campaign_approval. */
  decideCampaignApproval(params = {}) {
    return this.callTool("traxy_decide_campaign_approval", params);
  }

  /** Calls live MCP tool traxy_archive_outbound_campaign. */
  archiveOutboundCampaign(params = {}) {
    return this.callTool("traxy_archive_outbound_campaign", params);
  }

  /** Calls live MCP tool traxy_set_outbound_play_live. */
  setOutboundPlayLive(params = {}) {
    return this.callTool("traxy_set_outbound_play_live", params);
  }

  /** Calls live MCP tool traxy_update_outbound_heyreach. */
  updateOutboundHeyreach(params = {}) {
    return this.callTool("traxy_update_outbound_heyreach", params);
  }

  /** Calls live MCP tool traxy_get_inbox_conversation. */
  getInboxConversation(params = {}) {
    return this.callTool("traxy_get_inbox_conversation", params);
  }

  /** Calls live MCP tool traxy_reply_inbox_conversation. */
  replyInboxConversation(params = {}) {
    return this.callTool("traxy_reply_inbox_conversation", params);
  }

  /** Calls live MCP tool traxy_create_photo_upload. */
  createPhotoUpload(params = {}) {
    return this.callTool("traxy_create_photo_upload", params);
  }

  /** Calls live MCP tool traxy_pause_inbox_sequence. */
  pauseInboxSequence(params = {}) {
    return this.callTool("traxy_pause_inbox_sequence", params);
  }

  /** Calls live MCP tool traxy_stop_inbox_sequence. */
  stopInboxSequence(params = {}) {
    return this.callTool("traxy_stop_inbox_sequence", params);
  }

  /** Calls live MCP tool traxy_update_senders. */
  updateSenders(params = {}) {
    return this.callTool("traxy_update_senders", params);
  }

  /** Calls live MCP tool traxy_open_sender_connect. */
  openSenderConnect(params = {}) {
    return this.callTool("traxy_open_sender_connect", params);
  }

  /** Calls live MCP tool traxy_update_slack_integration_settings. */
  updateSlackIntegrationSettings(params = {}) {
    return this.callTool("traxy_update_slack_integration_settings", params);
  }

  /** Calls live MCP tool traxy_update_hubspot_integration_settings. */
  updateHubspotIntegrationSettings(params = {}) {
    return this.callTool("traxy_update_hubspot_integration_settings", params);
  }

  /** Calls live MCP tool traxy_update_heyreach_integration. */
  updateHeyreachIntegration(params = {}) {
    return this.callTool("traxy_update_heyreach_integration", params);
  }

  /** Calls live MCP tool traxy_call_tool (runs another read tool by name). */
  callNamedTool(name, args = {}) {
    return this.callTool("traxy_call_tool", { name, arguments: args });
  }

  /** Calls live MCP tool traxy_call_changing_tool (runs another changing tool by name). */
  callChangingTool(name, args = {}) {
    return this.callTool("traxy_call_changing_tool", { name, arguments: args });
  }
}
