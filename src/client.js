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
      clientVersion = "1.0.0",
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
}
