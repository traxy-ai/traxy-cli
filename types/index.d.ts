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

  // v1.1.0: typed helpers for every live traxy MCP tool (full MCP parity).
  /** Calls live MCP tool traxy_get_guide. */
  getGuide(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_playbook. */
  updatePlaybook(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_get_campaign_context. */
  getCampaignContext(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_build_audience. */
  buildAudience(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_add_lead. */
  addLead(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_save_lead_view. */
  saveLeadView(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_list_lead_engagements. */
  listLeadEngagements(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_get_lead_activity. */
  getLeadActivity(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_tag_leads. */
  tagLeads(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_read_post. */
  readPost(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_preview_post_engagers. */
  previewPostEngagers(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_qualify_linkedin_post. */
  qualifyLinkedinPost(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_list_post_qualified_leads. */
  listPostQualifiedLeads(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_start_agent_run. */
  startAgentRun(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_discovery_agent_settings. */
  updateDiscoveryAgentSettings(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_watchlist_profile. */
  updateWatchlistProfile(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_preview_website_visitors_setup. */
  previewWebsiteVisitorsSetup(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_enable_website_visitors. */
  enableWebsiteVisitors(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_verify_website_visitors. */
  verifyWebsiteVisitors(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_create_campaign_draft. */
  createCampaignDraft(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_campaign_draft. */
  updateCampaignDraft(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_get_campaign_draft. */
  getCampaignDraft(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_list_campaign_drafts. */
  listCampaignDrafts(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_delete_campaign_draft. */
  deleteCampaignDraft(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_duplicate_campaign. */
  duplicateCampaign(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_campaign_brief. */
  updateCampaignBrief(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_test_campaign. */
  testCampaign(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_launch_campaign. */
  launchCampaign(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_list_campaign_leads. */
  listCampaignLeads(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_add_leads_to_campaign. */
  addLeadsToCampaign(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_set_lead_messages. */
  setLeadMessages(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_edit_scheduled_messages. */
  editScheduledMessages(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_campaign_leads_to_current_steps. */
  updateCampaignLeadsToCurrentSteps(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_skip_campaign_leads. */
  skipCampaignLeads(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_list_campaign_approvals. */
  listCampaignApprovals(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_rewrite_campaign_approval. */
  rewriteCampaignApproval(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_decide_campaign_approval. */
  decideCampaignApproval(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_archive_outbound_campaign. */
  archiveOutboundCampaign(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_set_outbound_play_live. */
  setOutboundPlayLive(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_outbound_heyreach. */
  updateOutboundHeyreach(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_get_inbox_conversation. */
  getInboxConversation(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_reply_inbox_conversation. */
  replyInboxConversation(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_create_photo_upload. */
  createPhotoUpload(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_pause_inbox_sequence. */
  pauseInboxSequence(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_stop_inbox_sequence. */
  stopInboxSequence(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_senders. */
  updateSenders(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_open_sender_connect. */
  openSenderConnect(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_slack_integration_settings. */
  updateSlackIntegrationSettings(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_hubspot_integration_settings. */
  updateHubspotIntegrationSettings(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_update_heyreach_integration. */
  updateHeyreachIntegration(params?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_call_tool. */
  callNamedTool(name: string, args?: Record<string, unknown>): Promise<unknown>;
  /** Calls live MCP tool traxy_call_changing_tool. */
  callChangingTool(name: string, args?: Record<string, unknown>): Promise<unknown>;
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
  /** Also accept the redirected callback URL pasted on stdin (automatic on headless Linux). */
  manual?: boolean;
  input?: NodeJS.ReadableStream;
  onAuthUrl?: (url: string, info?: { redirectUri: string; manual: boolean; headless: boolean }) => void;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<{ credentials: StoredCredentials; credentialsPath: string }>;

// v1.2.0: local mode engine (offline, deterministic, no account required).

export type LocalRow = Record<string, unknown>;
export type LocalChannel = "linkedin-note" | "linkedin-dm" | "email";

export interface IcpRules {
  name: string;
  titles: { include: string[]; exclude: string[] };
  industries: { include: string[]; exclude: string[] };
  locations: { include: string[]; exclude: string[] };
  company_size: { min: number; max: number } | null;
  exclude_domains: string[];
  exclude_companies: string[];
  weights: { title: number; company_size: number; industry: number; location: number; contact: number };
  min_score: number | null;
  require_contact: boolean;
}

export interface SuppressionList {
  emails: Set<string>;
  domains: Set<string>;
  linkedin: Set<string>;
  count: number;
}

export interface ScoredLead extends LocalRow {
  icp_score: number;
  icp_status: "qualified" | "excluded" | "below_min";
  icp_reasons: string;
  duplicate_of_row?: number;
}

export interface ScoreLeadsResult {
  leads: ScoredLead[];
  excluded: ScoredLead[];
  duplicates: ScoredLead[];
  summary: {
    input: number;
    qualified: number;
    excluded: number;
    below_min: number;
    duplicates_removed: number;
    min_score: number | null;
  };
}

export interface LintIssue {
  severity: "error" | "warning";
  rule: string;
  message: string;
}

export interface LintResult {
  row: number;
  id?: unknown;
  channel: string;
  chars: number;
  status: "pass" | "warn" | "fail";
  errors: number;
  warnings: number;
  issues: LintIssue[];
}

export type QueueStatus = "pending" | "approved" | "rejected";

export interface QueueItem {
  id: number;
  status: QueueStatus;
  channel: string;
  lead: LocalRow;
  draft: string;
  subject: string;
  note: string;
  created_at: string;
  updated_at: string;
  pushed_at?: string;
}

export declare const LOCAL_FILES: { icp: string; leads: string; queue: string; suppression: string };
export declare const CHANNELS: LocalChannel[];
export declare const CHANNEL_LIMITS: Record<LocalChannel, { maxChars: number; maxSubjectChars?: number }>;
export declare const DEFAULT_SPAM_PHRASES: string[];
export declare const DEFAULT_WEIGHTS: IcpRules["weights"];

export declare function parseCsv(text: string): { headers: string[]; records: LocalRow[] };
export declare function toCsv(records: LocalRow[], headers?: string[]): string;
export declare function readTable(path: string): LocalRow[];
export declare function writeTable(path: string, records: LocalRow[], format?: "csv" | "json"): "csv" | "json";
export declare function parseYaml(text: string): unknown;
/** Normalizes an ICP definition (object, YAML text, or JSON text). */
export declare function parseIcp(input: string | Record<string, unknown> | null | undefined): IcpRules;
export declare function loadIcp(path: string): IcpRules;
export declare function parseSize(value: unknown): { min: number; max: number } | null;
export declare function parseSuppression(text: string): SuppressionList;
export declare function loadSuppression(path?: string): SuppressionList;
export declare function suppressionMatch(record: LocalRow, suppression: SuppressionList | null): string | null;
export declare function keywordMatch(text: string, keyword: string): boolean;
export declare function normalizeEmail(email: string): string;
export declare function normalizeDomain(value: string): string;
export declare function normalizeLinkedinUrl(url: string): string;
export declare function normalizeChannel(channel: string): string;
export declare function scoreLeads(
  records: LocalRow[],
  options?: {
    icp?: IcpRules | string | Record<string, unknown>;
    suppression?: SuppressionList | null;
    minScore?: number | null;
    dedupe?: boolean;
  }
): ScoreLeadsResult;
export declare function lintDrafts(
  records: LocalRow[],
  options?: {
    channel?: LocalChannel | string;
    suppression?: SuppressionList | null;
    limits?: Partial<Record<LocalChannel, { maxChars?: number; maxSubjectChars?: number }>>;
    spamPhrases?: string[];
    openerWords?: number;
  }
): { results: LintResult[]; summary: { drafts: number; pass: number; warn: number; fail: number } };
export declare function scaffoldWorkspace(
  dir?: string,
  options?: { force?: boolean }
): { dir: string; created: string[]; skipped: string[] };

export declare class LocalQueue {
  constructor(path?: string);
  path: string;
  readonly items: QueueItem[];
  load(): this;
  save(): this;
  add(entry?: { channel?: string; lead?: LocalRow; draft?: string; subject?: string; note?: string; status?: QueueStatus }): QueueItem;
  addRows(rows: LocalRow[], defaults?: { channel?: string; draft?: string }): QueueItem[];
  get(id: number | string): QueueItem;
  setStatus(ids: Array<number | string>, status: QueueStatus, note?: string): QueueItem[];
  edit(id: number | string, changes?: Record<string, unknown>): QueueItem;
  list(status?: QueueStatus | "all"): QueueItem[];
  counts(): { total: number; pending: number; approved: number; rejected: number };
  static toRows(items: QueueItem[]): LocalRow[];
  export(path: string, options?: { status?: QueueStatus | "all"; format?: "csv" | "json" }): { path: string; format: string; count: number };
}
