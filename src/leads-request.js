const DEFAULT_API_URL = "https://api.traxy.ai/api/v1/customer";
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;
const DEFAULT_INITIAL_DELAY_MS = 5 * 1000;
const DEFAULT_POLL_INTERVAL_MS = 30 * 1000;
const TERMINAL_STATUSES = new Set(["completed", "partial", "failed"]);

function parseJsonOrText(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function readResponse(response) {
  const text = await response.text();
  return { body: parseJsonOrText(text), text };
}

function responseData(body) {
  return body && typeof body === "object" && body.data && typeof body.data === "object" ? body.data : body;
}

function errorDetails(body, text, status) {
  const error = body && typeof body === "object" && body.error && typeof body.error === "object" ? body.error : body;
  return {
    message: error?.message || body?.message || text || `HTTP ${status}`,
    signupUrl: error?.signupUrl || error?.signup_url || body?.signupUrl || body?.signup_url || null,
  };
}

function printRefusal(body, text, status) {
  const details = errorDetails(body, text, status);
  process.stderr.write(`traxy: ${details.message}\n`);
  if (details.signupUrl) process.stderr.write(`Signup: ${details.signupUrl}\n`);
}

function leadValue(lead, ...keys) {
  for (const key of keys) {
    const value = lead?.[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return "-";
}

function nestedValue(value, ...keys) {
  if (!value || typeof value !== "object") return value;
  return leadValue(value, ...keys);
}

function printLeads(data) {
  const leads = Array.isArray(data?.leads) ? data.leads : [];
  for (const lead of leads) {
    const company = typeof lead.company === "string" ? lead.company : nestedValue(lead.company, "name", "companyName");
    const signal = typeof lead.signal === "string" ? lead.signal : lead.signal || {};
    const activity = typeof lead.activity === "string" ? lead.activity : lead.activity || {};
    const signalTopic = typeof signal === "string" ? signal : signal.topic || signal.signalTopic || lead.signalTopic || lead.signal_topic || "-";
    const activityLink = typeof activity === "string" ? activity : activity.link || activity.url || lead.activityLink || lead.activity_link || "-";
    process.stdout.write(`Name: ${leadValue(lead, "name", "fullName")}\n`);
    process.stdout.write(`Title: ${leadValue(lead, "title", "jobTitle")}\n`);
    process.stdout.write(`Company: ${company || "-"}\n`);
    process.stdout.write(`ICP match: ${leadValue(lead, "icpMatch", "icpMatchPercent", "icp_match_percent")}\n`);
    process.stdout.write(`Signal topic: ${signalTopic}\n`);
    process.stdout.write(`Activity link: ${activityLink}\n`);
  }
}

function printNormalResult(data) {
  printLeads(data);
  if (data?.nextStep) process.stdout.write(`Next step: ${data.nextStep}\n`);
}

function maskHeaders(headers) {
  const masked = { ...headers };
  if (masked.Authorization) masked.Authorization = "Bearer ****";
  return masked;
}

export function resolveLeadApiUrl(override, env = process.env) {
  const raw = override || env.TRAXY_API_URL || env.TRAXY_MCP_URL || DEFAULT_API_URL;
  const url = new URL(raw);
  const pathname = url.pathname.replace(/\/+$/, "");
  if (pathname.endsWith("/api/v1/customer")) {
    url.pathname = pathname;
  } else if (pathname.endsWith("/api/v1/mcp")) {
    url.pathname = `${pathname.slice(0, -4)}/customer`;
  } else if (pathname.endsWith("/api/v1")) {
    url.pathname = `${pathname}/customer`;
  } else {
    url.pathname = `${pathname}/api/v1/customer`;
  }
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function parseDuration(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const text = String(value).trim().toLowerCase();
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h)?$/.exec(text);
  if (!match) return NaN;
  const amount = Number(match[1]);
  const multiplier = match[2] === "h" ? 60 * 60 * 1000 : match[2] === "m" ? 60 * 1000 : match[2] === "s" ? 1000 : 1;
  return amount * multiplier;
}

export function parseLeadRequestArgs(argv) {
  const opts = { timeoutMs: DEFAULT_TIMEOUT_MS };
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const take = (name) => {
      const value = argv[++i];
      if (!value || value.startsWith("-")) throw new Error(`${name} requires a value`);
      return value;
    };
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--api-key") opts.apiKey = take("--api-key");
    else if (arg.startsWith("--api-key=")) opts.apiKey = arg.slice(10);
    else if (arg === "--anonymous") opts.anonymous = true;
    else if (arg === "--agent") opts.agent = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--max-leads") opts.maxLeads = Number(take("--max-leads"));
    else if (arg.startsWith("--max-leads=")) opts.maxLeads = Number(arg.slice(13));
    else if (arg === "--depth") opts.depth = take("--depth");
    else if (arg.startsWith("--depth=")) opts.depth = arg.slice(8);
    else if (arg === "--callback-url") opts.callbackUrl = take("--callback-url");
    else if (arg.startsWith("--callback-url=")) opts.callbackUrl = arg.slice(15);
    else if (arg === "--timeout") opts.timeoutMs = parseDuration(take("--timeout"), DEFAULT_TIMEOUT_MS);
    else if (arg.startsWith("--timeout=")) opts.timeoutMs = parseDuration(arg.slice(10), DEFAULT_TIMEOUT_MS);
    else if (arg === "--url" || arg === "--api-url") opts.url = take(arg);
    else if (arg.startsWith("--url=") || arg.startsWith("--api-url=")) opts.url = arg.slice(arg.indexOf("=") + 1);
    else if (arg.startsWith("-")) throw new Error(`unknown option "${arg}"`);
    else positionals.push(arg);
  }
  if (opts.help) return { positionals, opts };
  if (positionals.length !== 1) throw new Error("leads request requires a website");
  if (opts.maxLeads !== undefined && (!Number.isInteger(opts.maxLeads) || opts.maxLeads < 1 || opts.maxLeads > 100)) {
    throw new Error("--max-leads must be an integer from 1 to 100");
  }
  if (opts.depth !== undefined && opts.depth !== "auto" && opts.depth !== "fast") {
    throw new Error("--depth must be auto or fast");
  }
  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs < 0) throw new Error("--timeout must be a non-negative duration");
  return { positionals, opts };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** CLI.1-6: submit and poll a customer lead request without storing local state. */
export async function runLeadRequest({ website, options = {}, env = process.env, fetchImpl = globalThis.fetch, sleepImpl = sleep, now = Date.now } = {}) {
  const apiUrl = resolveLeadApiUrl(options.url, env);
  const endpoint = `${apiUrl}/lead-requests`;
  const key = options.anonymous ? null : (options.apiKey || env.TRAXY_API_KEY || null);
  const headers = { Accept: "application/json", "Content-Type": "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  const body = { website };
  if (options.maxLeads !== undefined) body.maxLeads = options.maxLeads;
  if (options.depth !== undefined) body.depth = options.depth;
  if (options.callbackUrl !== undefined) body.callbackUrl = options.callbackUrl;

  if (options.dryRun) {
    process.stdout.write(`${JSON.stringify({ method: "POST", url: endpoint, headers: maskHeaders(headers), body }, null, 2)}\n`);
    return 0;
  }

  let posted;
  try {
    const response = await fetchImpl(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
    const parsed = await readResponse(response);
    if (!response.ok) {
      printRefusal(parsed.body, parsed.text, response.status);
      return 1;
    }
    posted = responseData(parsed.body);
  } catch (error) {
    process.stderr.write(`traxy: ${error?.message || String(error)}\n`);
    return 1;
  }

  const requestId = posted?.id || posted?.requestId || posted?.request_id;
  if (!requestId) {
    process.stderr.write("traxy: lead request response did not include an id\n");
    return 1;
  }
  const startedAt = now();
  const timeoutMs = options.timeoutMs ?? parseDuration(env.TRAXY_LEADS_REQUEST_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
  const initialDelayMs = options.initialDelayMs ?? parseDuration(env.TRAXY_LEADS_REQUEST_INITIAL_DELAY_MS, DEFAULT_INITIAL_DELAY_MS);
  const pollIntervalMs = options.pollIntervalMs ?? parseDuration(env.TRAXY_LEADS_REQUEST_POLL_INTERVAL_MS, DEFAULT_POLL_INTERVAL_MS);
  let current = posted;
  let first = true;

  while (true) {
    const remaining = timeoutMs - (now() - startedAt);
    if (remaining <= 0) {
      if (options.agent) process.stdout.write(`${JSON.stringify(current)}\n`);
      else {
        printNormalResult(current);
        process.stdout.write(`Request ID: ${requestId}\n`);
      }
      return 2;
    }
    const delay = Math.min(first ? initialDelayMs : pollIntervalMs, remaining);
    first = false;
    if (delay > 0) await sleepImpl(delay);
    if (now() - startedAt >= timeoutMs) {
      if (options.agent) process.stdout.write(`${JSON.stringify(current)}\n`);
      else {
        printNormalResult(current);
        process.stdout.write(`Request ID: ${requestId}\n`);
      }
      return 2;
    }

    try {
      const response = await fetchImpl(`${endpoint}/${encodeURIComponent(requestId)}`, { method: "GET", headers });
      const parsed = await readResponse(response);
      if (!response.ok) {
        printRefusal(parsed.body, parsed.text, response.status);
        return 1;
      }
      current = responseData(parsed.body);
    } catch (error) {
      process.stderr.write(`traxy: ${error?.message || String(error)}\n`);
      return 1;
    }

    if (TERMINAL_STATUSES.has(current?.status)) {
      if (options.agent) process.stdout.write(`${JSON.stringify(current)}\n`);
      else printNormalResult(current);
      return 0;
    }
  }
}

export { DEFAULT_API_URL };
