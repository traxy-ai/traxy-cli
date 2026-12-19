export declare const ENDPOINTS: {
  readonly default: "https://api.traxy.ai/api/v1/mcp";
  readonly claude: "https://api.traxy.ai/api/v1/mcp/claude";
  readonly chatgpt: "https://api.traxy.ai/api/v1/mcp/chatgpt";
};

export declare const DEFAULT_MCP_URL: "https://api.traxy.ai/api/v1/mcp";
export declare const DEFAULT_OAUTH_METADATA_URL: "https://api.traxy.ai/.well-known/oauth-authorization-server";
export declare const DEFAULT_RESOURCE_METADATA_URL: "https://api.traxy.ai/.well-known/oauth-protected-resource";

export interface OAuthMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
  revocation_endpoint?: string;
  scopes_supported?: string[];
  [key: string]: unknown;
}

export interface StoredCredentials {
  mcp_url: string;
  client_id?: string;
  access_token: string;
  refresh_token?: string | null;
  token_type?: string;
  scope?: string | null;
  expires_at?: number | null;
  updated_at?: string;
}

export interface TraxyClientOptions {
  /** Custom remote MCP URL. Defaults to https://api.traxy.ai/api/v1/mcp */
  url?: string;
  /** Shortcut profile: "claude" or "chatgpt" */
  profile?: "default" | "claude" | "chatgpt";
  /** OAuth 2.1 Bearer access token */
  token?: string;
  /** Alias for token */
  apiKey?: string;
  /** Default workspace UUID passed to workspace-scoped tool calls */
  workspaceId?: string;
  /** Custom path to credentials.json */
  credentialsPath?: string;
  clientName?: string;
  clientVersion?: string;
  fetch?: typeof globalThis.fetch;
  env?: Record<string, string | undefined>;
}

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export interface FindLeadsParams {
  title?: string;
  view?: "all" | "active" | "snoozed" | "done" | "clients" | "bad";
  rules?: {
    match: "all" | "any";
    rules: Record<string, unknown>[];
  };
  sort?:
    | "name"
    | "title"
    | "company"
    | "engagedWith"
    | "lastEngagementAt"
    | "firstSeenAt"
    | "leadLocation"
    | "location"
    | "industry"
    | "companySize"
    | "icpMatchPercent"
    | "intentScore"
    | "best"
    | "signalOccurredAt"
    | "signalRelevance"
    | "leadTier"
    | "phone"
    | "workEmail";
  sortOrder?: "asc" | "desc";
  query?: string;
  topics?: string[];
  icpMatchRange?: { min?: number; max?: number };
  limit?: number;
  workspaceId?: string;
}

export interface FindPostsParams {
  authors: "leads" | "anyone";
  topics?: string[];
  minIcpMatchPercent?: number;
  days?: number;
  minEngagements?: number;
  locations?: string[];
  anyLocation?: boolean;
  sort?: "engagement" | "recent";
  limit?: number;
  title?: string;
  workspaceId?: string;
}

export interface OutboundPerformanceParams {
  campaignId?: string;
  groupBy?: string;
  workspaceId?: string;
}

export interface ListSendersParams {
  senderIds?: string[];
  senderNames?: string[];
  show?: boolean;
  workspaceId?: string;
}

export interface WorkQueueParams {
  since?: string;
  workspaceId?: string;
}

export interface ListWebsiteVisitorsParams {
  result?:
    | "CHECKING"
    | "NEW_LEAD"
    | "ALREADY_IN_LEADS"
    | "UNQUALIFIED"
    | "NOT_ENOUGH_DATA"
    | "COMPANY_ONLY"
    | "OVER_CAPACITY";
  kind?: "COMPANY" | "PERSON";
  search?: string;
  page?: number;
  limit?: number;
  workspaceId?: string;
}

export interface ListInboxConversationsParams {
  view?: "UNRESPONDED" | "UNREAD" | "REPLIED" | "ALL" | "ARCHIVED";
  cursor?: string;
  limit?: number;
  channel?: "LINKEDIN" | "EMAIL" | "INSTAGRAM";
  senderId?: string;
  q?: string;
  response?: "POSITIVE" | "OTHER";
  tagIds?: string[];
  leadId?: string;
  workspaceId?: string;
}

export interface FindToolsParams {
  query?: string;
  names?: string[];
  limit?: number;
}

export declare class TraxyError extends Error {
  status: number | null;
  code: string | number | null;
  data: unknown;
  constructor(message: string, details?: { status?: number | null; code?: string | number | null; data?: unknown });
}

export declare class TraxyClient {
  readonly url: string;
  sessionId: string | null;
  initialized: boolean;
  serverInfo: Record<string, unknown> | null;

  constructor(options?: TraxyClientOptions);

  initialize(): Promise<Record<string, unknown>>;
  listTools(): Promise<McpToolDefinition[]>;
  callToolRaw(name: string, args?: Record<string, unknown>): Promise<Record<string, unknown>>;
  callTool<T = unknown>(name: string, args?: Record<string, unknown>): Promise<T>;

  listWorkspaces(): Promise<unknown>;
  findLeads(params?: FindLeadsParams): Promise<unknown>;
  getLead(leadId: string, workspaceId?: string): Promise<unknown>;
  listCampaigns(workspaceId?: string): Promise<unknown>;
  getPlaybook(workspaceId?: string): Promise<unknown>;
  findPosts(params: FindPostsParams): Promise<unknown>;
  getOutboundPerformance(params?: OutboundPerformanceParams): Promise<unknown>;
  listSenders(params?: ListSendersParams): Promise<unknown>;
  getWorkQueue(params?: WorkQueueParams): Promise<unknown>;
  listWebsiteVisitors(params?: ListWebsiteVisitorsParams): Promise<unknown>;
  listInboxConversations(params?: ListInboxConversationsParams): Promise<unknown>;
  findTools(params?: FindToolsParams): Promise<unknown>;
}

export declare function parseSseJsonMessages(text: string): Record<string, unknown>[];
export declare function unwrapToolResult(result: unknown): unknown;
export declare function getCredentialsPath(env?: Record<string, string | undefined>): string;
export declare function loadCredentials(credentialsPath?: string): StoredCredentials | null;
export declare function saveCredentials(creds: StoredCredentials, credentialsPath?: string): string;
export declare function clearCredentials(credentialsPath?: string): boolean;
export declare function resolveEnvToken(env?: Record<string, string | undefined>): string | null;
export declare function createPkcePair(): { verifier: string; challenge: string; method: "S256" };
export declare function discoverOAuthMetadata(mcpUrl?: string, fetchImpl?: typeof globalThis.fetch): Promise<OAuthMetadata>;
export declare function refreshAccessToken(
  creds: StoredCredentials,
  options?: { mcpUrl?: string; fetchImpl?: typeof globalThis.fetch }
): Promise<StoredCredentials | null>;
export declare function resolveAccessToken(options?: {
  token?: string | null;
  env?: Record<string, string | undefined>;
  credentialsPath?: string;
  mcpUrl?: string;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<{ accessToken: string | null; source: "option" | "env" | "credentials" | "none" }>;
export declare function loginWithOAuth(options?: {
  mcpUrl?: string;
  credentialsPath?: string;
  openBrowser?: boolean;
  timeoutMs?: number;
  onAuthUrl?: (url: string) => void;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<{ credentials: StoredCredentials; credentialsPath: string }>;
