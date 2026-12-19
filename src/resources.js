// First-class resource commands for traxy CLI v1.1.0.
// Every action maps to one verified live traxy MCP tool.
// Option specs: [flag, param, type, description, transform]
//   types: string | number | boolean | true | strings | numbers | json

export const TOOL_ACTIONS = {
  listWorkspaces: { tool: "traxy_list_workspaces", summary: "List accessible traxy workspaces", options: [] },
  getGuide: {
    tool: "traxy_get_guide",
    summary: "Read the traxy outbound guide written for AI assistants",
    options: [["topic", "topic", "string", "Guide topic, e.g. overview, campaign-design, messages, research, safety"]],
  },
  getPlaybook: { tool: "traxy_get_playbook", summary: "Read the workspace outbound playbook", options: [] },
  updatePlaybook: {
    tool: "traxy_update_playbook",
    summary: "Change the workspace playbook (sections, append, goal, booking link)",
    options: [
      ["expected-revision", "expectedRevision", "number", "Revision returned by playbook get"],
      ["sections", "sections", "json", "JSON object of sections to replace"],
      ["append", "append", "json", "JSON object of entries to append per section"],
      ["goal", "goal", "json", "JSON goal or null"],
      ["booking-link", "bookingLink", "string", "https booking link, or null"],
      ["campaign-rules", "campaignRules", "json", "JSON object mapping campaignId to rules text"],
      ["clear", "clear", "strings", "Fields to clear (repeatable or comma separated)"],
      ["restore-revision", "restoreRevision", "number", "Restore a previous revision"],
    ],
  },
  getWorkQueue: {
    tool: "traxy_get_work_queue",
    summary: "Check the workspace outbound work queue",
    options: [["since", "since", "string", "ISO timestamp to look back from"]],
  },
  getCampaignContext: {
    tool: "traxy_get_campaign_context",
    summary: "Get campaign context: saved views, senders, and workspace setup",
    options: [["view-ids", "viewIds", "strings", "Saved view IDs (repeatable or comma separated)"]],
  },
  buildAudience: {
    tool: "traxy_build_audience",
    summary: "Build a lead audience by titles, seniority, location, industry, signals",
    options: [
      ["titles", "titles", "strings", "Job titles"],
      ["seniorities", "seniorities", "strings", "Seniority levels"],
      ["locations", "locations", "strings", "Locations"],
      ["industries", "industries", "strings", "Industries"],
      ["company-sizes", "companySizes", "strings", "Company sizes"],
      ["keywords", "keywords", "strings", "Keywords"],
      ["signals", "signals", "strings", "Signals: warm, related, activity, icp_match"],
      ["engaged-within-days", "engagedWithinDays", "number", "Engaged within the last N days"],
      ["icp-min", "icpMin", "number", "Minimum ICP match percent"],
      ["min-followers", "minFollowers", "number", "Minimum followers"],
      ["max-followers", "maxFollowers", "number", "Maximum followers"],
      ["linkedin-activity", "linkedinActivity", "json", "JSON LinkedIn activity filter"],
      ["save-as-view", "saveAsView", "json", "JSON saved view to create"],
    ],
  },
  findLeads: {
    tool: "traxy_find_leads",
    summary: "Find B2B leads matching your ideal customer profile",
    options: [
      ["query", "query", "string", "Free-text search"],
      ["title", "title", "string", "Job title filter"],
      ["view", "view", "string", "View: all, active, snoozed, done, clients, bad"],
      ["rules", "rules", "json", "JSON filter rules"],
      ["sort", "sort", "string", "Sort field, e.g. best, icpMatchPercent, lastEngagementAt"],
      ["sort-order", "sortOrder", "string", "asc or desc"],
      ["topic", "topics", "strings", "Topic filter (repeatable)"],
      ["topics", "topics", "strings", "Topic filter"],
      ["icp-match-range", "icpMatchRange", "json", "JSON range with min and max"],
      ["limit", "limit", "number", "Maximum number of leads"],
    ],
  },
  addLead: {
    tool: "traxy_add_lead",
    summary: "Add people as leads from their LinkedIn profile URLs",
    positionals: [{ name: "linkedinUrl", param: "linkedinUrl", required: false }],
    options: [
      ["linkedin-url", "linkedinUrl", "string", "One LinkedIn profile URL"],
      ["linkedin-urls", "linkedinUrls", "json", "JSON array of up to 25 URLs or objects"],
      ["allow-excluded-company", "allowExcludedCompany", "boolean", "Only after the user confirms adding someone at an excluded company"],
      ["from-post", "fromPost", "json", "JSON post the person engaged with"],
      ["from-job", "fromJob", "json", "JSON job posting the person was found from"],
      ["list-name", "listName", "string", "Lead list name"],
      ["add-as-is", "addAsIs", "boolean", "Only when the user asks to add people as they are, whatever their fit"],
    ],
  },
  saveLeadView: {
    tool: "traxy_save_lead_view",
    summary: "Save a lead view (segment) from filters",
    positionals: [{ name: "name", param: "name", required: false }],
    options: [
      ["name", "name", "string", "View name"],
      ["color", "color", "string", "gray, blue, green, amber, red, violet"],
      ["icon", "icon", "string", "View icon"],
      ["view", "view", "string", "Base view: all, active, snoozed, done, clients, bad"],
      ["rules", "rules", "json", "JSON filter rules"],
      ["post-id", "postId", "string", "Restrict to leads from a post"],
      ["query", "query", "string", "Free-text search"],
      ["topic", "topics", "strings", "Topic filter"],
      ["icp-match-range", "icpMatchRange", "json", "JSON range with min and max"],
      ["allow-empty", "allowEmpty", "boolean", "Allow saving a view with no matching leads"],
    ],
  },
  getLead: {
    tool: "traxy_get_lead",
    summary: "Get full profile and context for one lead",
    positionals: [{ name: "leadId", param: "leadId", required: true }],
    options: [["lead-id", "leadId", "string", "Lead UUID"]],
  },
  listLeadEngagements: {
    tool: "traxy_list_lead_engagements",
    summary: "List a lead's LinkedIn engagements",
    positionals: [{ name: "leadId", param: "leadId", required: true }],
    options: [
      ["lead-id", "leadId", "string", "Lead UUID"],
      ["limit", "limit", "number", "Maximum results"],
      ["cursor", "cursor", "string", "Pagination cursor"],
      ["engagement-type", "engagementType", "string", "LIKE, COMMENT, REPOST, POST_AUTHOR"],
      ["monitored-profile-id", "monitoredProfileId", "string", "Monitored profile UUID"],
      ["post-id", "postId", "string", "Post ID"],
      ["date-from", "dateFrom", "string", "Start date"],
      ["date-to", "dateTo", "string", "End date"],
    ],
  },
  getLeadActivity: {
    tool: "traxy_get_lead_activity",
    summary: "Get recent LinkedIn activity for leads",
    positionals: [{ name: "leadIds", param: "leadIds", required: false, list: true }],
    options: [
      ["lead-ids", "leadIds", "strings", "Lead UUIDs"],
      ["days", "days", "number", "Look-back window in days"],
      ["posts-per-lead", "postsPerLead", "number", "Posts per lead"],
      ["refresh", "refresh", "boolean", "Refresh activity from LinkedIn"],
    ],
  },
  tagLeads: {
    tool: "traxy_tag_leads",
    summary: "Add or remove tags on leads",
    options: [
      ["lead-ids", "leadIds", "strings", "Lead UUIDs (required)"],
      ["add", "add", "strings", "Tags to add"],
      ["remove", "remove", "strings", "Tags to remove"],
    ],
  },
  findPosts: {
    tool: "traxy_find_posts",
    summary: "Find posts from your leads or on specific topics",
    options: [
      ["authors", "authors", "string", "leads (default) or anyone"],
      ["topic", "topics", "strings", "Topic (repeatable)"],
      ["topics", "topics", "strings", "Topics"],
      ["min-icp-match-percent", "minIcpMatchPercent", "number", "Minimum ICP match percent"],
      ["days", "days", "number", "Look-back window in days"],
      ["min-engagements", "minEngagements", "number", "Minimum engagements"],
      ["locations", "locations", "strings", "Locations"],
      ["any-location", "anyLocation", "true", "Include posts from any location"],
      ["sort", "sort", "string", "engagement or recent"],
      ["limit", "limit", "number", "Maximum results"],
      ["title", "title", "string", "Author job title filter"],
    ],
    defaults: { authors: "leads" },
  },
  readPost: {
    tool: "traxy_read_post",
    summary: "Read a LinkedIn post",
    positionals: [{ name: "postUrl", param: "postUrl", required: true }],
    options: [["post-url", "postUrl", "string", "LinkedIn post URL"]],
  },
  previewPostEngagers: {
    tool: "traxy_preview_post_engagers",
    summary: "Preview a post's audience before finding leads from it",
    positionals: [{ name: "postUrl", param: "postUrl", required: true }],
    options: [["post-url", "postUrl", "string", "LinkedIn post URL"]],
  },
  qualifyLinkedinPost: {
    tool: "traxy_qualify_linkedin_post",
    summary: "Find and qualify leads from a LinkedIn post's engagers (uses lead capacity)",
    positionals: [{ name: "postUrl", param: "postUrl", required: true }],
    options: [
      ["post-url", "postUrl", "string", "LinkedIn post URL"],
      ["idempotency-key", "idempotencyKey", "string", "Idempotency key"],
      ["requalify", "requalify", "boolean", "Requalify a post already checked"],
      ["confirm-lead-usage", "confirmLeadUsage", "true", "Required: confirm that finding leads uses lead capacity"],
    ],
  },
  listPostQualifiedLeads: {
    tool: "traxy_list_post_qualified_leads",
    summary: "List leads qualified from a post",
    positionals: [{ name: "postId", param: "postId", required: true }],
    options: [
      ["post-id", "postId", "string", "Post ID"],
      ["limit", "limit", "number", "Maximum results"],
      ["cursor", "cursor", "string", "Pagination cursor"],
    ],
  },
  startAgentRun: {
    tool: "traxy_start_agent_run",
    summary: "Start a discovery agent run that finds new leads (uses lead capacity)",
    options: [
      ["query", "query", "string", "What kind of leads to find"],
      ["keywords", "keywords", "strings", "Keywords"],
      ["confirm-lead-usage", "confirmLeadUsage", "true", "Required: confirm that finding leads uses lead capacity"],
    ],
  },
  updateDiscoveryAgentSettings: {
    tool: "traxy_update_discovery_agent_settings",
    summary: "Update discovery agent settings (enable, cadence, saved queries, keywords)",
    options: [
      ["enabled", "enabled", "boolean", "Turn the discovery agent on or off"],
      ["cadence-minutes", "cadenceMinutes", "number", "120 or 240"],
      ["saved-queries", "savedQueries", "strings", "Saved queries"],
      ["keywords", "keywords", "strings", "Keywords"],
    ],
  },
  updateWatchlistProfile: {
    tool: "traxy_update_watchlist_profile",
    summary: "Update a tracked creator or watchlist profile",
    positionals: [{ name: "monitoredProfileId", param: "monitoredProfileId", required: true }],
    options: [
      ["monitored-profile-id", "monitoredProfileId", "string", "Monitored profile UUID"],
      ["state", "state", "string", "ACTIVE or PAUSED"],
      ["profile-type", "profileType", "string", "TEAMMATE, COMPETITOR, INFLUENCER, ..."],
      ["is-self", "isSelf", "boolean", "Mark as your own profile"],
      ["custom-relationship-label", "customRelationshipLabel", "string", "Custom label, or null"],
      ["selected-company-resource-key", "selectedCompanyResourceKey", "string", "Company resource key, or null"],
    ],
  },
  listWebsiteVisitors: {
    tool: "traxy_list_website_visitors",
    summary: "List identified website visitors",
    options: [
      ["result", "result", "string", "Filter by result, e.g. CHECKING, NEW_LEAD, ALREADY_IN_LEADS"],
      ["kind", "kind", "string", "COMPANY or PERSON"],
      ["search", "search", "string", "Search text"],
      ["page", "page", "number", "Page number"],
      ["limit", "limit", "number", "Maximum results"],
    ],
  },
  previewWebsiteVisitorsSetup: {
    tool: "traxy_preview_website_visitors_setup",
    summary: "Preview website visitors tracking setup for a domain",
    positionals: [{ name: "domain", param: "domain", required: true }],
    options: [["domain", "domain", "string", "Website domain"]],
  },
  enableWebsiteVisitors: {
    tool: "traxy_enable_website_visitors",
    summary: "Enable website visitors tracking for a domain",
    positionals: [{ name: "domain", param: "domain", required: true }],
    options: [
      ["domain", "domain", "string", "Website domain"],
      ["approved-workspace-id", "approvedWorkspaceId", "string", "Workspace UUID approved for tracking (required)"],
      ["confirm", "confirm", "true", "Required: confirm enabling tracking"],
    ],
  },
  verifyWebsiteVisitors: {
    tool: "traxy_verify_website_visitors",
    summary: "Verify the tracking script on the connected public site",
    positionals: [{ name: "domain", param: "domain", required: true }],
    options: [["domain", "domain", "string", "Website domain"]],
  },
  createCampaignDraft: {
    tool: "traxy_create_campaign_draft",
    summary: "Create an outbound campaign draft",
    options: [
      ["title", "title", "string", "Campaign title"],
      ["separate-campaign", "separateCampaign", "boolean", "Create a separate campaign"],
      ["saved-view-ids", "savedViewIds", "strings", "Saved lead view UUIDs for the audience"],
      ["sequence", "sequence", "json", "JSON sequence definition"],
      ["sender-names", "senderNames", "strings", "Sender account names"],
      ["delivery-mode", "deliveryMode", "string", "HUMAN or AUTO"],
      ["audience", "audience", "string", "VIEWS, ALL_LEADS, or CHOSEN"],
      ["other-campaign-leads", "otherCampaignLeads", "string", "SKIP or MOVE"],
      ["personalization", "personalization", "json", "JSON personalization settings"],
      ["sequence-template-id", "sequenceTemplateId", "string", "Sequence template ID"],
      ["share-leads-with", "shareLeadsWith", "string", "Campaign to share leads with, or null"],
      ["writing-brief", "writingBrief", "string", "Writing brief for messages"],
      ["split-weight", "splitWeight", "number", "Split weight"],
      ["ab-test", "abTest", "json", "JSON A/B test settings"],
      ["cadence", "cadence", "json", "JSON LinkedIn cadence settings"],
      ["email-cadence", "emailCadence", "json", "JSON email cadence settings"],
    ],
  },
  updateCampaignDraft: {
    tool: "traxy_update_campaign_draft",
    summary: "Update an outbound campaign draft",
    positionals: [{ name: "draftId", param: "draftId", required: true }],
    options: [],
  },
  getCampaignDraft: {
    tool: "traxy_get_campaign_draft",
    summary: "Get an outbound campaign draft",
    positionals: [{ name: "draftId", param: "draftId", required: true }],
    options: [["draft-id", "draftId", "string", "Draft UUID"]],
  },
  listCampaignDrafts: { tool: "traxy_list_campaign_drafts", summary: "List outbound campaign drafts", options: [] },
  deleteCampaignDraft: {
    tool: "traxy_delete_campaign_draft",
    summary: "Delete an outbound campaign draft",
    positionals: [{ name: "draftId", param: "draftId", required: true }],
    options: [
      ["draft-id", "draftId", "string", "Draft UUID"],
      ["expected-revision", "expectedRevision", "number", "Revision last read"],
    ],
  },
  duplicateCampaign: {
    tool: "traxy_duplicate_campaign",
    summary: "Duplicate a campaign or draft",
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["draft-id", "draftId", "string", "Draft UUID"],
      ["new-title", "newTitle", "string", "Title for the copy"],
      ["keep-audience", "keepAudience", "boolean", "Keep the audience"],
    ],
  },
  updateCampaignBrief: {
    tool: "traxy_update_campaign_brief",
    summary: "Update a campaign's writing brief",
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["draft-id", "draftId", "string", "Draft UUID"],
      ["expected-revision", "expectedRevision", "number", "Revision last read (required)"],
      ["writing-brief", "writingBrief", "string", "New writing brief"],
      ["restore-revision", "restoreRevision", "number", "Restore a previous brief revision"],
    ],
  },
  testCampaign: {
    tool: "traxy_test_campaign",
    summary: "Generate test messages for a campaign draft",
    positionals: [{ name: "draftId", param: "draftId", required: true }],
    options: [
      ["draft-id", "draftId", "string", "Draft UUID"],
      ["lead-ids", "leadIds", "strings", "Lead UUIDs to test on"],
      ["count", "count", "number", "Number of test leads"],
      ["rerun", "rerun", "boolean", "Rerun the test"],
      ["wait-seconds", "waitSeconds", "number", "Seconds to wait for results"],
    ],
  },
  launchCampaign: {
    tool: "traxy_launch_campaign",
    summary: "Launch a campaign draft",
    positionals: [{ name: "draftId", param: "draftId", required: false }],
    options: [["draft-id", "draftId", "string", "Draft UUID"]],
  },
  listCampaignLeads: {
    tool: "traxy_list_campaign_leads",
    summary: "List leads in a campaign or draft",
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["draft-id", "draftId", "string", "Draft UUID"],
      ["filter", "filter", "string", "ALL, NEEDS_MESSAGES_OR_APPROVAL, ..."],
      ["limit", "limit", "number", "Maximum results"],
      ["offset", "offset", "number", "Offset"],
    ],
  },
  addLeadsToCampaign: {
    tool: "traxy_add_leads_to_campaign",
    summary: "Add leads to a campaign or draft",
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["draft-id", "draftId", "string", "Draft UUID"],
      ["lead-ids", "leadIds", "strings", "Lead UUIDs (shorthand for --leads)", "leadsFromIds"],
      ["leads", "leads", "json", "JSON array of leads to add"],
    ],
  },
  setLeadMessages: {
    tool: "traxy_set_lead_messages",
    summary: "Set the messages written for leads in a campaign",
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["draft-id", "draftId", "string", "Draft UUID"],
      ["leads", "leads", "json", "JSON array of leads with expectedRevision and messages"],
      ["approve", "approve", "boolean", "Approve the messages"],
      ["confirm-started", "confirmStarted", "true", "Confirm changes to a started campaign"],
    ],
  },
  editScheduledMessages: {
    tool: "traxy_edit_scheduled_messages",
    summary: "Edit scheduled messages for leads in a live campaign",
    positionals: [{ name: "campaignId", param: "campaignId", required: true }],
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["leads", "leads", "json", "JSON array of lead edits"],
      ["lead-ids", "leadIds", "strings", "Lead UUIDs"],
      ["steps", "steps", "json", "JSON steps to edit"],
    ],
  },
  updateCampaignLeadsToCurrentSteps: {
    tool: "traxy_update_campaign_leads_to_current_steps",
    summary: "Move campaign leads onto the campaign's current steps",
    positionals: [{ name: "campaignId", param: "campaignId", required: true }],
    options: [["campaign-id", "campaignId", "string", "Campaign UUID"]],
  },
  skipCampaignLeads: {
    tool: "traxy_skip_campaign_leads",
    summary: "Skip leads in a campaign",
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["draft-id", "draftId", "string", "Draft UUID"],
      ["leads", "leads", "json", "JSON array of leads with leadId and reason"],
    ],
  },
  listCampaignApprovals: {
    tool: "traxy_list_campaign_approvals",
    summary: "List messages waiting for approval",
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["limit", "limit", "number", "Maximum results"],
      ["cursor", "cursor", "string", "Pagination cursor"],
    ],
  },
  rewriteCampaignApproval: {
    tool: "traxy_rewrite_campaign_approval",
    summary: "Rewrite a message waiting for approval",
    positionals: [{ name: "approvalId", param: "approvalId", required: true }],
    options: [
      ["approval-id", "approvalId", "string", "Approval ID"],
      ["expected-revision", "expectedRevision", "number", "Revision last read (required)"],
      ["messages", "messages", "json", "JSON array of message strings or arrays (required)"],
      ["approve", "approve", "boolean", "Approve after rewriting"],
    ],
  },
  decideCampaignApproval: {
    tool: "traxy_decide_campaign_approval",
    summary: "Approve or skip a message waiting for approval",
    positionals: [{ name: "approvalId", param: "approvalId", required: true }],
    options: [
      ["approval-id", "approvalId", "string", "Approval ID"],
      ["expected-revision", "expectedRevision", "number", "Revision last read (required)"],
      ["decision", "decision", "string", "APPROVE or SKIP (required)"],
    ],
  },
  approveCampaignApproval: {
    tool: "traxy_decide_campaign_approval",
    summary: "Approve a message waiting for approval",
    positionals: [{ name: "approvalId", param: "approvalId", required: true }],
    options: [
      ["approval-id", "approvalId", "string", "Approval ID"],
      ["expected-revision", "expectedRevision", "number", "Revision last read (required)"],
    ],
    defaults: { decision: "APPROVE" },
  },
  skipCampaignApproval: {
    tool: "traxy_decide_campaign_approval",
    summary: "Skip a message waiting for approval",
    positionals: [{ name: "approvalId", param: "approvalId", required: true }],
    options: [
      ["approval-id", "approvalId", "string", "Approval ID"],
      ["expected-revision", "expectedRevision", "number", "Revision last read (required)"],
    ],
    defaults: { decision: "SKIP" },
  },
  getOutboundPerformance: {
    tool: "traxy_get_outbound_performance",
    summary: "Get outbound campaign performance metrics",
    options: [
      ["campaign", "campaignId", "string", "Campaign UUID"],
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["group-by", "groupBy", "string", "Group results by field"],
    ],
  },
  archiveOutboundCampaign: {
    tool: "traxy_archive_outbound_campaign",
    summary: "Archive an outbound campaign",
    positionals: [{ name: "campaignId", param: "campaignId", required: true }],
    options: [["campaign-id", "campaignId", "string", "Campaign UUID"]],
  },
  setOutboundPlayLive: {
    tool: "traxy_set_outbound_play_live",
    summary: "Set an outbound play live or not live",
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["enabled", "enabled", "boolean", "true to go live, false to stop (required)"],
    ],
  },
  updateOutboundHeyreach: {
    tool: "traxy_update_outbound_heyreach",
    summary: "Update HeyReach outbound settings for a campaign",
    options: [
      ["campaign-id", "campaignId", "string", "Campaign UUID"],
      ["expected-operation-id", "expectedOperationId", "string", "Operation ID (required)"],
      ["approved-at", "approvedAt", "string", "Approval timestamp (required)"],
      ["linkedin-account-ids", "linkedInAccountIds", "numbers", "HeyReach LinkedIn account IDs (required)"],
      ["settings", "settings", "json", "JSON HeyReach settings (required)"],
    ],
  },
  listInboxConversations: {
    tool: "traxy_list_inbox_conversations",
    summary: "List workspace inbox conversations",
    options: [
      ["view", "view", "string", "UNRESPONDED, UNREAD, REPLIED, ALL, ARCHIVED"],
      ["cursor", "cursor", "string", "Pagination cursor"],
      ["limit", "limit", "number", "Maximum results"],
      ["channel", "channel", "string", "LINKEDIN, EMAIL, INSTAGRAM"],
      ["sender-id", "senderId", "string", "Sender UUID"],
      ["query", "q", "string", "Search text"],
      ["q", "q", "string", "Search text"],
      ["response", "response", "string", "POSITIVE or OTHER"],
      ["tag-ids", "tagIds", "strings", "Tag IDs"],
      ["lead-id", "leadId", "string", "Lead UUID"],
    ],
  },
  getInboxConversation: {
    tool: "traxy_get_inbox_conversation",
    summary: "Get one inbox conversation",
    positionals: [{ name: "conversationId", param: "conversationId", required: true }],
    options: [["conversation-id", "conversationId", "string", "Conversation ID"]],
  },
  replyInboxConversation: {
    tool: "traxy_reply_inbox_conversation",
    summary: "Reply to an inbox conversation (sends a real message)",
    positionals: [{ name: "conversationId", param: "conversationId", required: true }],
    options: [
      ["conversation-id", "conversationId", "string", "Conversation ID"],
      ["channel", "channel", "string", "LINKEDIN, EMAIL, INSTAGRAM (required)"],
      ["sender-account-id", "senderAccountId", "string", "Sender account ID (required)"],
      ["subject", "subject", "string", "Email subject"],
      ["body", "bodyText", "string", "Reply text (required)"],
      ["body-text", "bodyText", "string", "Reply text"],
      ["photo-url", "photoUrl", "string", "Photo URL"],
      ["confirm-send", "confirmSend", "true", "Required: confirm sending the reply"],
    ],
  },
  createPhotoUpload: { tool: "traxy_create_photo_upload", summary: "Create a photo upload for inbox replies", options: [] },
  pauseInboxSequence: {
    tool: "traxy_pause_inbox_sequence",
    summary: "Pause the outbound sequence for a conversation",
    positionals: [{ name: "conversationId", param: "conversationId", required: true }],
    options: [["conversation-id", "conversationId", "string", "Conversation ID"]],
  },
  stopInboxSequence: {
    tool: "traxy_stop_inbox_sequence",
    summary: "Stop the outbound sequence for a conversation",
    positionals: [{ name: "conversationId", param: "conversationId", required: true }],
    options: [["conversation-id", "conversationId", "string", "Conversation ID"]],
  },
  listSenders: {
    tool: "traxy_list_senders",
    summary: "List connected LinkedIn and email sender accounts",
    options: [
      ["sender-ids", "senderIds", "strings", "Sender UUIDs"],
      ["sender-names", "senderNames", "strings", "Sender names"],
      ["show", "show", "boolean", "Show hidden details"],
    ],
  },
  updateSenders: {
    tool: "traxy_update_senders",
    summary: "Update sender accounts (sending, limits, signature, status)",
    positionals: [{ name: "senderIds", param: "senderIds", required: false, list: true }],
    options: [
      ["sender-ids", "senderIds", "strings", "Sender UUIDs (required)"],
      ["signature", "signature", "string", "Email signature, or null"],
      ["sending", "sending", "boolean", "Enable or disable sending"],
      ["settings", "settings", "json", "JSON sender settings (timezone, active hours, daily limits)"],
      ["daily-inmail-limit", "dailyInmailLimit", "number", "Daily InMail limit"],
      ["warmup", "warmup", "json", "JSON warmup settings"],
      ["status", "status", "string", "PAUSED or ACTIVE"],
    ],
  },
  openSenderConnect: {
    tool: "traxy_open_sender_connect",
    summary: "Get a link to connect a LinkedIn, Instagram, or email sender account",
    positionals: [{ name: "method", param: "method", required: true }],
    options: [
      ["method", "method", "string", "LINKEDIN, INSTAGRAM, GMAIL, ..."],
      ["reconnect-sender-id", "reconnectSenderId", "string", "Sender UUID to reconnect"],
    ],
  },
  updateSlackIntegrationSettings: {
    tool: "traxy_update_slack_integration_settings",
    summary: "Update Slack integration settings",
    options: [
      ["enabled", "enabled", "boolean", "Enable or disable"],
      ["auto-send", "autoSend", "boolean", "Auto-send qualified leads"],
      ["auto-send-threshold", "autoSendThreshold", "number", "Auto-send threshold"],
      ["daily-summary-enabled", "dailySummaryEnabled", "boolean", "Daily summary"],
      ["reply-notifications-enabled", "replyNotificationsEnabled", "boolean", "Reply notifications"],
      ["settings", "settings", "json", "JSON object with any other Slack settings"],
    ],
  },
  updateHubspotIntegrationSettings: {
    tool: "traxy_update_hubspot_integration_settings",
    summary: "Update HubSpot integration settings",
    options: [
      ["enabled", "enabled", "boolean", "Enable or disable"],
      ["auto-send", "autoSend", "boolean", "Auto-send qualified leads"],
      ["company-creation-mode", "companyCreationMode", "string", "CREATE or IGNORE"],
      ["contact-creation-mode", "contactCreationMode", "string", "CREATE or IGNORE"],
      ["property-mappings", "propertyMappings", "json", "JSON array of property mappings"],
      ["settings", "settings", "json", "JSON object with any other HubSpot settings"],
    ],
  },
  updateHeyreachIntegration: {
    tool: "traxy_update_heyreach_integration",
    summary: "Update HeyReach integration settings",
    options: [
      ["enabled", "enabled", "boolean", "Enable or disable"],
      ["auto-send", "autoSend", "boolean", "Auto-send qualified leads"],
      ["destination-type", "destinationType", "string", "CAMPAIGN or LIST"],
      ["campaign-id", "campaignId", "number", "HeyReach campaign ID"],
      ["list-id", "listId", "number", "HeyReach list ID"],
      ["settings", "settings", "json", "JSON object with any other HeyReach settings"],
    ],
  },
};

TOOL_ACTIONS.updateCampaignDraft.options = [
  ["draft-id", "draftId", "string", "Draft UUID"],
  ...TOOL_ACTIONS.createCampaignDraft.options.filter((o) => o[1] !== "separateCampaign"),
];

export const RESOURCE_GROUPS = {
  workspaces: { summary: "Workspaces", default: "listWorkspaces", actions: { list: "listWorkspaces" } },
  leads: {
    summary: "Find, add, tag, and segment leads",
    default: "findLeads",
    actions: {
      find: "findLeads",
      list: "findLeads",
      search: "findLeads",
      get: "getLead",
      add: "addLead",
      tag: "tagLeads",
      engagements: "listLeadEngagements",
      activity: "getLeadActivity",
      "save-view": "saveLeadView",
      "build-audience": "buildAudience",
      audience: "buildAudience",
      context: "getCampaignContext",
      "from-post": "listPostQualifiedLeads",
    },
  },
  audience: {
    summary: "Build lead audiences and read campaign context",
    default: "buildAudience",
    actions: { build: "buildAudience", context: "getCampaignContext" },
  },
  campaigns: {
    summary: "Create, edit, test, launch, and manage outbound campaigns",
    default: "listCampaignDrafts",
    actions: {
      list: "listCampaignDrafts",
      create: "createCampaignDraft",
      update: "updateCampaignDraft",
      get: "getCampaignDraft",
      delete: "deleteCampaignDraft",
      duplicate: "duplicateCampaign",
      brief: "updateCampaignBrief",
      test: "testCampaign",
      launch: "launchCampaign",
      leads: "listCampaignLeads",
      "add-leads": "addLeadsToCampaign",
      "set-messages": "setLeadMessages",
      "edit-scheduled": "editScheduledMessages",
      "update-steps": "updateCampaignLeadsToCurrentSteps",
      "skip-leads": "skipCampaignLeads",
      approvals: "listCampaignApprovals",
      "rewrite-approval": "rewriteCampaignApproval",
      "decide-approval": "decideCampaignApproval",
      approve: "approveCampaignApproval",
      skip: "skipCampaignApproval",
      archive: "archiveOutboundCampaign",
      performance: "getOutboundPerformance",
      "set-live": "setOutboundPlayLive",
      context: "getCampaignContext",
    },
  },
  outbound: {
    summary: "Outbound performance, approvals, plays, and the guide",
    default: "getOutboundPerformance",
    actions: {
      performance: "getOutboundPerformance",
      queue: "getWorkQueue",
      guide: "getGuide",
      approvals: "listCampaignApprovals",
      approve: "approveCampaignApproval",
      skip: "skipCampaignApproval",
      "decide-approval": "decideCampaignApproval",
      "rewrite-approval": "rewriteCampaignApproval",
      archive: "archiveOutboundCampaign",
      "set-live": "setOutboundPlayLive",
      launch: "launchCampaign",
      heyreach: "updateOutboundHeyreach",
    },
  },
  messages: {
    summary: "Write, edit, and approve outbound messages",
    actions: {
      set: "setLeadMessages",
      "edit-scheduled": "editScheduledMessages",
      approvals: "listCampaignApprovals",
      approve: "approveCampaignApproval",
      skip: "skipCampaignApproval",
      decide: "decideCampaignApproval",
      rewrite: "rewriteCampaignApproval",
      test: "testCampaign",
    },
  },
  approvals: {
    summary: "Review and decide messages waiting for approval",
    default: "listCampaignApprovals",
    actions: {
      list: "listCampaignApprovals",
      approve: "approveCampaignApproval",
      skip: "skipCampaignApproval",
      decide: "decideCampaignApproval",
      rewrite: "rewriteCampaignApproval",
    },
  },
  queue: { summary: "Workspace outbound work queue", default: "getWorkQueue", actions: { get: "getWorkQueue", list: "getWorkQueue" } },
  inbox: {
    summary: "Inbox conversations and replies",
    default: "listInboxConversations",
    actions: {
      list: "listInboxConversations",
      get: "getInboxConversation",
      reply: "replyInboxConversation",
      pause: "pauseInboxSequence",
      stop: "stopInboxSequence",
      "photo-upload": "createPhotoUpload",
    },
  },
  playbook: { summary: "Workspace outbound playbook", default: "getPlaybook", actions: { get: "getPlaybook", update: "updatePlaybook" } },
  guide: { summary: "traxy outbound guide for AI assistants", default: "getGuide", actions: { get: "getGuide" } },
  senders: {
    summary: "Sender accounts",
    default: "listSenders",
    actions: { list: "listSenders", update: "updateSenders", connect: "openSenderConnect" },
  },
  creators: {
    summary: "Tracked creators and watchlist profiles",
    actions: { update: "updateWatchlistProfile", pause: "updateWatchlistProfile", resume: "updateWatchlistProfile" },
    presets: { pause: { state: "PAUSED" }, resume: { state: "ACTIVE" } },
  },
  watchlist: { summary: "Tracked creators and watchlist profiles", actions: { update: "updateWatchlistProfile" } },
  signals: {
    summary: "Buying signals: posts, post engagers, and discovery agent runs",
    default: "findPosts",
    actions: {
      posts: "findPosts",
      "read-post": "readPost",
      "preview-engagers": "previewPostEngagers",
      "qualify-post": "qualifyLinkedinPost",
      "post-leads": "listPostQualifiedLeads",
      "agent-run": "startAgentRun",
      "agent-settings": "updateDiscoveryAgentSettings",
      activity: "getLeadActivity",
      engagements: "listLeadEngagements",
    },
  },
  posts: {
    summary: "Find and read LinkedIn posts and their engagers",
    default: "findPosts",
    actions: {
      find: "findPosts",
      read: "readPost",
      "preview-engagers": "previewPostEngagers",
      qualify: "qualifyLinkedinPost",
      "qualified-leads": "listPostQualifiedLeads",
    },
  },
  agent: {
    summary: "Discovery agent runs and settings",
    actions: { start: "startAgentRun", run: "startAgentRun", settings: "updateDiscoveryAgentSettings" },
  },
  visitors: {
    summary: "Website visitors",
    default: "listWebsiteVisitors",
    actions: {
      list: "listWebsiteVisitors",
      "preview-setup": "previewWebsiteVisitorsSetup",
      enable: "enableWebsiteVisitors",
      verify: "verifyWebsiteVisitors",
    },
  },
  integrations: {
    summary: "Slack, HubSpot, and HeyReach integration settings",
    actions: { slack: "updateSlackIntegrationSettings", hubspot: "updateHubspotIntegrationSettings", heyreach: "updateHeyreachIntegration" },
  },
  performance: { summary: "Outbound performance", default: "getOutboundPerformance", actions: { get: "getOutboundPerformance" } },
};

export const LEGACY_BARE_COMMANDS = new Set([
  "workspaces",
  "leads",
  "campaigns",
  "playbook",
  "posts",
  "performance",
  "senders",
  "queue",
  "visitors",
  "inbox",
]);

function camelToKebab(s) {
  return s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
}

function coerce(value, type, flag) {
  if (type === "number") {
    const n = Number(value);
    if (!Number.isFinite(n)) throw new Error("--" + flag + " expects a number, got \"" + value + "\"");
    return n;
  }
  if (type === "boolean") {
    if (value === undefined || value === "true") return true;
    if (value === "false") return false;
    throw new Error("--" + flag + " expects true or false");
  }
  if (type === "json") {
    try {
      return JSON.parse(value);
    } catch (err) {
      throw new Error("--" + flag + " expects JSON: " + err.message);
    }
  }
  if (value === "null") return null;
  return value;
}

function splitList(value, numeric) {
  const parts = String(value)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!numeric) return parts;
  return parts.map((p) => {
    const n = Number(p);
    if (!Number.isFinite(n)) throw new Error("expected numbers, got \"" + p + "\"");
    return n;
  });
}

const GLOBAL_VALUE_FLAGS = new Set(["url", "workspace", "token"]);
const GLOBAL_BOOL_FLAGS = new Set(["claude", "chatgpt", "raw", "no-browser", "json"]);

export function parseResourceArgs(action, argv) {
  const specs = new Map();
  for (const opt of action.options || []) {
    const [flag, param, type, , transform] = opt;
    const spec = { param, type, transform };
    specs.set(flag, spec);
    specs.set(camelToKebab(param), spec);
    specs.set(param, spec);
  }
  const globals = {};
  const flags = {};
  const positionals = [];
  let help = false;
  let inputJson = null;
  const leadsFromIds = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      help = true;
      continue;
    }
    if (!a.startsWith("--")) {
      positionals.push(a);
      continue;
    }
    let key = a.slice(2);
    let inline;
    const eq = key.indexOf("=");
    if (eq !== -1) {
      inline = key.slice(eq + 1);
      key = key.slice(0, eq);
    }
    let negate = false;
    if (key.startsWith("no-") && !specs.has(key) && specs.has(key.slice(3)) && specs.get(key.slice(3)).type === "boolean") {
      negate = true;
      key = key.slice(3);
    }
    const takeValue = () => {
      if (inline !== undefined) return inline;
      const next = argv[i + 1];
      if (next === undefined) throw new Error("--" + key + " requires a value");
      i++;
      return next;
    };

    if (
      key === "input" ||
      key === "args" ||
      (key === "json" && inline !== undefined) ||
      (key === "json" && argv[i + 1] && /^[\[{]/.test(argv[i + 1]))
    ) {
      const raw = takeValue();
      try {
        inputJson = JSON.parse(raw);
      } catch (err) {
        throw new Error("invalid JSON arguments: " + err.message);
      }
      continue;
    }
    if (key === "json") continue;
    if (GLOBAL_VALUE_FLAGS.has(key)) {
      globals[key] = takeValue();
      continue;
    }
    if (GLOBAL_BOOL_FLAGS.has(key) && !specs.has(key)) {
      globals[key] = true;
      continue;
    }
    const spec = specs.get(key);
    if (!spec) throw new Error("unknown option \"--" + key + "\" for this command. Run with --help to see options.");
    if (spec.type === "true") {
      flags[spec.param] = true;
      continue;
    }
    if (spec.type === "boolean") {
      let v;
      if (inline !== undefined) v = coerce(inline, "boolean", key);
      else if (argv[i + 1] === "true" || argv[i + 1] === "false") v = argv[++i] === "true";
      else v = true;
      flags[spec.param] = negate ? !v : v;
      continue;
    }
    const raw = takeValue();
    if (spec.type === "strings" || spec.type === "numbers") {
      const vals = raw.trim().startsWith("[") ? coerce(raw, "json", key) : splitList(raw, spec.type === "numbers");
      if (!Array.isArray(vals)) throw new Error("--" + key + " expects a list");
      if (spec.transform === "leadsFromIds") leadsFromIds.push(...vals);
      else flags[spec.param] = [...(Array.isArray(flags[spec.param]) ? flags[spec.param] : []), ...vals];
      continue;
    }
    flags[spec.param] = coerce(raw, spec.type, key);
  }

  if (inputJson !== null && (typeof inputJson !== "object" || Array.isArray(inputJson))) {
    throw new Error("--input expects a JSON object");
  }
  const args = { ...(action.defaults || {}), ...(inputJson || {}), ...flags };
  if (leadsFromIds.length > 0 && args.leads === undefined) {
    args.leads = leadsFromIds.map((leadId) => ({ leadId }));
  }
  if (globals.workspace && args.workspaceId === undefined) args.workspaceId = globals.workspace;
  return { positionals, args, globals, help };
}

export function applyPositionals(action, positionals, args) {
  const specs = action.positionals || [];
  let idx = 0;
  for (const p of specs) {
    if (idx >= positionals.length) break;
    if (args[p.param] !== undefined) continue;
    if (p.list) {
      args[p.param] = positionals.slice(idx).flatMap((v) => splitList(v, false));
      idx = positionals.length;
    } else {
      args[p.param] = positionals[idx++];
    }
  }
  if (idx < positionals.length) throw new Error("unexpected argument \"" + positionals[idx] + "\"");
  for (const p of specs) {
    if (p.required && args[p.param] === undefined) throw new Error("missing <" + p.name + ">. Run with --help for usage.");
  }
  return args;
}

function usageLine(group, sub, action) {
  const pos = (action.positionals || []).map((p) => (p.required ? "<" + p.name + ">" : "[" + p.name + "]")).join(" ");
  return "traxy " + group + (sub ? " " + sub : "") + (pos ? " " + pos : "") + " [options]";
}

export function groupHelp(group) {
  const g = RESOURCE_GROUPS[group];
  const lines = ["traxy " + group + ": " + g.summary, "", "Usage:"];
  if (g.default) {
    lines.push("  " + usageLine(group, "", TOOL_ACTIONS[g.default]) + "   (" + TOOL_ACTIONS[g.default].tool + ")");
  } else {
    lines.push("  traxy " + group + " <subcommand> [options]");
  }
  lines.push("", "Subcommands:");
  const width = Math.max(...Object.keys(g.actions).map((k) => k.length)) + 2;
  for (const [sub, key] of Object.entries(g.actions)) {
    const a = TOOL_ACTIONS[key];
    lines.push("  " + sub.padEnd(width) + a.summary + " (" + a.tool + ")");
  }
  lines.push(
    "",
    "Common options:",
    "  --input '<json>'        Full tool arguments as JSON (flags override)",
    "  --workspace <uuid>      Workspace ID (or set TRAXY_WORKSPACE_ID)",
    "  --token <token>         Bearer access token",
    "  traxy call <tool> --json '<json>'   Call any live traxy MCP tool directly",
    "",
    "Run \"traxy " + group + " <subcommand> --help\" for the options of one subcommand."
  );
  return lines.join("\n") + "\n";
}

export function actionHelp(group, sub, actionKey) {
  const a = TOOL_ACTIONS[actionKey];
  const lines = [usageLine(group, sub, a), "", a.summary + ". Calls live MCP tool " + a.tool + ".", ""];
  const opts = [...(a.options || [])];
  if (opts.length) {
    lines.push("Options:");
    const width = Math.max(...opts.map((o) => o[0].length)) + 12;
    for (const [flag, , type, desc] of opts) {
      const label = type === "true" || type === "boolean" ? "--" + flag : "--" + flag + " <" + type + ">";
      lines.push("  " + label.padEnd(width) + desc);
    }
    lines.push("");
  }
  lines.push("  --input '<json>'        Full tool arguments as JSON (flags override)");
  lines.push("  --workspace <uuid>      Workspace ID (or set TRAXY_WORKSPACE_ID)");
  return lines.join("\n") + "\n";
}

/**
 * Decide how to handle "traxy <command> ...".
 * Returns null to fall through to v1.0 handling, { help } for help text,
 * or { actionKey, sub, rest }.
 */
export function resolveResource(command, rest) {
  const g = RESOURCE_GROUPS[command];
  if (!g) return null;
  const wantsHelp = rest.includes("--help") || rest.includes("-h");
  let firstIdx = -1;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith("-")) {
      if (["--url", "--workspace", "--token", "--input", "--args"].includes(a)) i++;
      continue;
    }
    firstIdx = i;
    break;
  }
  const first = firstIdx === -1 ? undefined : rest[firstIdx];
  if (first !== undefined && Object.prototype.hasOwnProperty.call(g.actions, first)) {
    const subRest = [...rest.slice(0, firstIdx), ...rest.slice(firstIdx + 1)];
    if (wantsHelp) return { help: actionHelp(command, first, g.actions[first]) };
    return { actionKey: g.actions[first], sub: first, rest: subRest };
  }
  if (LEGACY_BARE_COMMANDS.has(command)) {
    if (wantsHelp) return { help: groupHelp(command) };
    return null;
  }
  if (wantsHelp) {
    if (first === undefined || !g.default) return { help: groupHelp(command) };
    return { help: actionHelp(command, "", g.default) };
  }
  if (first !== undefined && !g.default) {
    throw new Error("unknown subcommand \"" + first + "\" for \"traxy " + command + "\". Run \"traxy " + command + " --help\".");
  }
  if (!g.default) return { help: groupHelp(command) };
  return { actionKey: g.default, sub: "", rest };
}

export function presetFor(group, sub) {
  return RESOURCE_GROUPS[group]?.presets?.[sub] || null;
}

export function coveredTools() {
  const set = new Set();
  for (const g of Object.values(RESOURCE_GROUPS)) for (const k of Object.values(g.actions)) set.add(TOOL_ACTIONS[k].tool);
  return [...set].sort();
}
