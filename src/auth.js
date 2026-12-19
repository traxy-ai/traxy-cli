import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { spawn } from "node:child_process";

export const DEFAULT_MCP_URL = "https://api.traxy.ai/api/v1/mcp";
export const DEFAULT_OAUTH_METADATA_URL = "https://api.traxy.ai/.well-known/oauth-authorization-server";
export const DEFAULT_RESOURCE_METADATA_URL = "https://api.traxy.ai/.well-known/oauth-protected-resource";

export const DEFAULT_OAUTH_ENDPOINTS = {
  issuer: "https://api.traxy.ai",
  authorization_endpoint: "https://api.traxy.ai/api/v1/mcp/oauth/authorize",
  token_endpoint: "https://api.traxy.ai/api/v1/mcp/oauth/token",
  registration_endpoint: "https://api.traxy.ai/api/v1/mcp/oauth/register",
  revocation_endpoint: "https://api.traxy.ai/api/v1/mcp/oauth/revoke",
};

export function getCredentialsPath(env = process.env) {
  if (env.TRAXY_CREDENTIALS_PATH) return env.TRAXY_CREDENTIALS_PATH;
  const xdg = env.XDG_CONFIG_HOME;
  const base = xdg && xdg.trim() ? xdg : join(homedir(), ".config");
  return join(base, "traxy", "credentials.json");
}

export function loadCredentials(credentialsPath = getCredentialsPath()) {
  if (!existsSync(credentialsPath)) return null;
  try {
    const raw = readFileSync(credentialsPath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCredentials(creds, credentialsPath = getCredentialsPath()) {
  mkdirSync(dirname(credentialsPath), { recursive: true, mode: 0o700 });
  writeFileSync(credentialsPath, JSON.stringify(creds, null, 2) + "\n", { mode: 0o600 });
  try {
    chmodSync(credentialsPath, 0o600);
  } catch {
    // Ignore on platforms that do not support POSIX chmod.
  }
  return credentialsPath;
}

export function clearCredentials(credentialsPath = getCredentialsPath()) {
  if (!existsSync(credentialsPath)) return false;
  unlinkSync(credentialsPath);
  return true;
}

export function resolveEnvToken(env = process.env) {
  const token = env.TRAXY_ACCESS_TOKEN || env.TRAXY_API_KEY || "";
  return token.trim() || null;
}

function base64Url(buf) {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function createPkcePair() {
  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge, method: "S256" };
}

export async function discoverOAuthMetadata(mcpUrl = DEFAULT_MCP_URL, fetchImpl = globalThis.fetch) {
  const origin = new URL(mcpUrl).origin;
  try {
    const res = await fetchImpl(`${origin}/.well-known/oauth-authorization-server`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const json = await res.json();
      if (json && json.authorization_endpoint && json.token_endpoint) {
        return json;
      }
    }
  } catch {
    // Fall back to verified defaults.
  }
  return { ...DEFAULT_OAUTH_ENDPOINTS };
}

export async function refreshAccessToken(creds, { mcpUrl = DEFAULT_MCP_URL, fetchImpl = globalThis.fetch } = {}) {
  if (!creds?.refresh_token || !creds?.client_id) return null;
  const meta = await discoverOAuthMetadata(mcpUrl, fetchImpl);
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: creds.refresh_token,
    client_id: creds.client_id,
  });
  const res = await fetchImpl(meta.token_endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.access_token) return null;
  const expiresAt = typeof data.expires_in === "number"
    ? Date.now() + data.expires_in * 1000
    : creds.expires_at ?? null;
  return {
    ...creds,
    access_token: data.access_token,
    refresh_token: data.refresh_token || creds.refresh_token,
    token_type: data.token_type || creds.token_type || "Bearer",
    scope: data.scope || creds.scope,
    expires_at: expiresAt,
    updated_at: new Date().toISOString(),
  };
}

export async function resolveAccessToken({
  token,
  env = process.env,
  credentialsPath = getCredentialsPath(env),
  mcpUrl = DEFAULT_MCP_URL,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (token && token.trim()) return { accessToken: token.trim(), source: "option" };
  const envToken = resolveEnvToken(env);
  if (envToken) return { accessToken: envToken, source: "env" };

  const creds = loadCredentials(credentialsPath);
  if (!creds?.access_token) return { accessToken: null, source: "none" };

  const isExpiring = typeof creds.expires_at === "number" && Date.now() >= creds.expires_at - 60_000;
  if (isExpiring && creds.refresh_token) {
    const refreshed = await refreshAccessToken(creds, { mcpUrl, fetchImpl });
    if (refreshed?.access_token) {
      saveCredentials(refreshed, credentialsPath);
      return { accessToken: refreshed.access_token, source: "credentials" };
    }
  }
  return { accessToken: creds.access_token, source: "credentials" };
}

function tryOpenBrowser(url) {
  const platform = process.platform;
  const cmd = platform === "darwin" ? "open" : platform === "win32" ? "cmd" : "xdg-open";
  const args = platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

function readManualCallback(input, state, resolveCode, rejectCode) {
  let buffer = "";
  const onData = (chunk) => {
    buffer += chunk.toString();
    let idx;
    while ((idx = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      let params;
      try {
        params = new URL(line, "http://127.0.0.1").searchParams;
      } catch {
        params = new URLSearchParams(line.replace(/^\?/, ""));
      }
      const err = params.get("error");
      if (err) {
        cleanup();
        rejectCode(new Error(`OAuth error: ${err}`));
        return;
      }
      const code = params.get("code") || (/^[A-Za-z0-9._~-]+$/.test(line) && !line.includes("=") ? line : null);
      const returnedState = params.get("state");
      if (!code || (returnedState !== null && returnedState !== state)) {
        process.stderr.write("traxy: that does not look like the sign-in callback URL. Paste the full redirected URL.\n");
        continue;
      }
      cleanup();
      resolveCode(code);
      return;
    }
  };
  const cleanup = () => {
    input.off("data", onData);
    if (typeof input.pause === "function") input.pause();
  };
  input.on("data", onData);
  if (typeof input.resume === "function") input.resume();
}

export async function loginWithOAuth({
  mcpUrl = DEFAULT_MCP_URL,
  credentialsPath = getCredentialsPath(),
  openBrowser = true,
  timeoutMs = 180_000,
  manual = false,
  input = process.stdin,
  onAuthUrl,
  fetchImpl = globalThis.fetch,
} = {}) {
  const meta = await discoverOAuthMetadata(mcpUrl, fetchImpl);
  const { verifier, challenge } = createPkcePair();
  const state = base64Url(randomBytes(24));

  let resolveCode;
  let rejectCode;
  const codePromise = new Promise((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });

  const server = http.createServer((req, res) => {
    try {
      const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
      if (reqUrl.pathname !== "/callback") {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }
      const err = reqUrl.searchParams.get("error");
      const errDesc = reqUrl.searchParams.get("error_description");
      const code = reqUrl.searchParams.get("code");
      const returnedState = reqUrl.searchParams.get("state");

      if (err) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end("<html><body><h2>traxy sign-in failed</h2><p>You can close this tab.</p></body></html>");
        rejectCode(new Error(`OAuth error: ${err}${errDesc ? ` (${errDesc})` : ""}`));
        return;
      }
      if (!code || returnedState !== state) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end("<html><body><h2>Invalid OAuth callback</h2><p>State mismatch or missing code.</p></body></html>");
        rejectCode(new Error("OAuth callback state mismatch or missing authorization code."));
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<html><body><h2>Signed in to traxy</h2><p>You can close this tab and return to your terminal.</p></body></html>");
      resolveCode(code);
    } catch (e) {
      rejectCode(e);
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const redirectUri = `http://127.0.0.1:${port}/callback`;

  const timer = setTimeout(() => {
    rejectCode(new Error("Timed out waiting for OAuth callback."));
  }, timeoutMs);

  try {
    // Dynamic client registration (OAuth 2.1 public PKCE client)
    const regRes = await fetchImpl(meta.registration_endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        client_name: "traxy CLI",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    });
    if (!regRes.ok) {
      const txt = await regRes.text().catch(() => "");
      throw new Error(`OAuth client registration failed (${regRes.status}): ${txt}`);
    }
    const client = await regRes.json();
    const clientId = client.client_id;
    if (!clientId) throw new Error("OAuth registration did not return a client_id.");

    const authUrl = new URL(meta.authorization_endpoint);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("code_challenge", challenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("resource", mcpUrl);

    // Headless or remote Linux sessions cannot receive the browser redirect on
    // 127.0.0.1, so manual mode also accepts the redirected callback URL pasted on stdin.
    const headless = process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
    const useManual = manual || headless;
    if (typeof onAuthUrl === "function") onAuthUrl(authUrl.toString(), { redirectUri, manual: useManual, headless });
    if (openBrowser && !manual) tryOpenBrowser(authUrl.toString());
    if (useManual) readManualCallback(input, state, resolveCode, rejectCode);

    const code = await codePromise;

    const tokenBody = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
      resource: mcpUrl,
    });
    const tokenRes = await fetchImpl(meta.token_endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: tokenBody.toString(),
    });
    if (!tokenRes.ok) {
      const txt = await tokenRes.text().catch(() => "");
      throw new Error(`OAuth token exchange failed (${tokenRes.status}): ${txt}`);
    }
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) throw new Error("OAuth token endpoint did not return an access_token.");

    const creds = {
      mcp_url: mcpUrl,
      client_id: clientId,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || null,
      token_type: tokenData.token_type || "Bearer",
      scope: tokenData.scope || null,
      expires_at: typeof tokenData.expires_in === "number" ? Date.now() + tokenData.expires_in * 1000 : null,
      updated_at: new Date().toISOString(),
    };
    const savedPath = saveCredentials(creds, credentialsPath);
    return { credentials: creds, credentialsPath: savedPath };
  } finally {
    clearTimeout(timer);
    server.close();
  }
}
