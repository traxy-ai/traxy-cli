// traxy local mode (v1.2.0): deterministic, offline outbound plumbing.
// No network, no account, no traxy prompts or scoring models. Every rule here is a
// plain structural check that the user controls through icp.yaml and their own lists.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";

export const LOCAL_FILES = {
  icp: "icp.yaml",
  leads: "leads.csv",
  queue: "queue.json",
  suppression: "suppression.txt",
};

export const CHANNELS = ["linkedin-note", "linkedin-dm", "email"];

// Structural limits only. LinkedIn connection notes are capped at 300 characters
// for most accounts; the other limits are conservative defaults you can override.
export const CHANNEL_LIMITS = {
  "linkedin-note": { maxChars: 300 },
  "linkedin-dm": { maxChars: 8000 },
  email: { maxChars: 5000, maxSubjectChars: 150 },
};

// ---------- CSV ----------

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const src = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((v) => v.trim() !== ""));
  if (nonEmpty.length === 0) return { headers: [], records: [] };
  const headers = nonEmpty[0].map((h) => h.trim());
  const records = nonEmpty.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = r[idx] === undefined ? "" : r[idx];
    });
    return obj;
  });
  return { headers, records };
}

function csvEscape(value) {
  if (value === null || value === undefined) return "";
  let s = Array.isArray(value) ? value.join("; ") : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(records, headers) {
  const cols = headers && headers.length ? [...headers] : [];
  for (const rec of records) {
    for (const k of Object.keys(rec)) if (!cols.includes(k)) cols.push(k);
  }
  const lines = [cols.map(csvEscape).join(",")];
  for (const rec of records) lines.push(cols.map((c) => csvEscape(rec[c])).join(","));
  return lines.join("\n") + "\n";
}

/** Reads a CSV or JSON file of rows. JSON may be an array or an object with a leads/drafts/items array. */
export function readTable(path) {
  if (!existsSync(path)) throw new Error(`file not found: ${path}`);
  const text = readFileSync(path, "utf8");
  const ext = extname(path).toLowerCase();
  const trimmed = text.trim();
  if (ext === ".json" || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let data;
    try {
      data = JSON.parse(trimmed || "[]");
    } catch (err) {
      throw new Error(`invalid JSON in ${path}: ${err.message}`);
    }
    if (Array.isArray(data)) return data.map((r) => (r && typeof r === "object" ? { ...r } : { value: r }));
    if (data && typeof data === "object") {
      for (const key of ["leads", "drafts", "items", "rows", "records"]) {
        if (Array.isArray(data[key])) return data[key].map((r) => (r && typeof r === "object" ? { ...r } : { value: r }));
      }
    }
    throw new Error(`${path}: expected a JSON array of rows (or an object with a leads/drafts array)`);
  }
  return parseCsv(text).records;
}

export function writeTable(path, records, format) {
  const fmt = format || (extname(path).toLowerCase() === ".json" ? "json" : "csv");
  const body = fmt === "json" ? JSON.stringify(records, null, 2) + "\n" : toCsv(records);
  writeFileSync(path, body);
  return fmt;
}

// ---------- Field access and normalization ----------

const FIELD_ALIASES = {
  first_name: ["first_name", "firstname", "first name", "first"],
  last_name: ["last_name", "lastname", "last name", "last"],
  full_name: ["full_name", "fullname", "name", "full name"],
  title: ["title", "job_title", "jobtitle", "job title", "position", "role", "headline"],
  company: ["company", "company_name", "companyname", "company name", "organization", "account"],
  domain: ["domain", "company_domain", "website", "company_website", "company website", "url"],
  industry: ["industry", "company_industry", "sector", "vertical"],
  company_size: ["company_size", "companysize", "company size", "employees", "employee_count", "headcount", "size"],
  location: ["location", "country", "geo", "region", "city"],
  linkedin_url: ["linkedin_url", "linkedin", "linkedinurl", "linkedin url", "linkedin_profile", "profile_url", "linkedin profile"],
  email: ["email", "email_address", "emailaddress", "e-mail", "work_email"],
};

function keyOf(k) {
  return String(k).trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function getField(record, canonical) {
  const aliases = FIELD_ALIASES[canonical] || [canonical];
  const wanted = aliases.map(keyOf);
  for (const k of Object.keys(record)) {
    if (wanted.includes(keyOf(k))) {
      const v = record[k];
      if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
    }
  }
  return "";
}

export function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase().replace(/^mailto:/, "");
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ""));
}

export function emailDomain(email) {
  const e = normalizeEmail(email);
  const at = e.lastIndexOf("@");
  return at === -1 ? "" : e.slice(at + 1);
}

export function normalizeDomain(value) {
  let d = String(value || "").trim().toLowerCase();
  if (!d) return "";
  d = d.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "");
  d = d.split(/[/?#]/)[0];
  return d;
}

/** Normalizes a LinkedIn profile URL to https://www.linkedin.com/in/<slug>. Returns "" if empty. */
export function normalizeLinkedinUrl(url) {
  let u = String(url || "").trim();
  if (!u) return "";
  u = u.replace(/^<|>$/g, "");
  if (!/^https?:\/\//i.test(u)) u = "https://" + u.replace(/^\/+/, "");
  let parsed;
  try {
    parsed = new URL(u);
  } catch {
    return String(url).trim().toLowerCase();
  }
  const host = parsed.hostname.toLowerCase();
  if (!/(^|\.)linkedin\.com$/.test(host)) return u.toLowerCase().replace(/\/+$/, "");
  let path = parsed.pathname.replace(/\/+$/, "");
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep raw path if it is not valid percent-encoding
  }
  const m = path.match(/^\/(in|pub|company|sales\/lead|sales\/people)\/([^/]+)/i);
  if (m) return `https://www.linkedin.com/${m[1].toLowerCase()}/${m[2].toLowerCase()}`;
  return `https://www.linkedin.com${path.toLowerCase()}`;
}

export function linkedinSlug(url) {
  const n = normalizeLinkedinUrl(url);
  const m = n.match(/linkedin\.com\/(?:in|pub|sales\/lead|sales\/people)\/([^/?#]+)/);
  return m ? m[1] : "";
}

/** Parses "51-200", "1,001-5,000", "500+", "10000", 42 into {min, max} or null. */
export function parseSize(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim().toLowerCase().replace(/,/g, "").replace(/employees?/g, "").trim();
  if (!s) return null;
  let m = s.match(/^(\d+(?:\.\d+)?)\s*(?:-|to|\u2013)\s*(\d+(?:\.\d+)?)$/);
  if (m) return { min: Number(m[1]), max: Number(m[2]) };
  m = s.match(/^(\d+(?:\.\d+)?)\s*\+$/) || s.match(/^(?:over|more than|>)\s*(\d+(?:\.\d+)?)$/);
  if (m) return { min: Number(m[1]), max: Infinity };
  m = s.match(/^(\d+(?:\.\d+)?)$/);
  if (m) return { min: Number(m[1]), max: Number(m[1]) };
  m = s.match(/^(\d+(?:\.\d+)?)\s*k\b/);
  if (m) return { min: Number(m[1]) * 1000, max: Number(m[1]) * 1000 };
  return null;
}

// ---------- YAML subset (for icp.yaml) ----------

function stripYamlComment(line) {
  let inS = false;
  let inD = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (c === "#" && !inS && !inD && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

function splitTopLevel(s, sep) {
  const out = [];
  let depth = 0;
  let inS = false;
  let inD = false;
  let cur = "";
  for (const c of s) {
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    if (!inS && !inD) {
      if (c === "[" || c === "{") depth++;
      if (c === "]" || c === "}") depth--;
      if (c === sep && depth === 0) {
        out.push(cur);
        cur = "";
        continue;
      }
    }
    cur += c;
  }
  out.push(cur);
  return out;
}

function parseYamlScalar(raw) {
  const s = raw.trim();
  if (s === "") return null;
  if ((s.startsWith('"') && s.endsWith('"') && s.length >= 2) || (s.startsWith("'") && s.endsWith("'") && s.length >= 2)) {
    const inner = s.slice(1, -1);
    return s.startsWith('"') ? inner.replace(/\\"/g, '"').replace(/\\n/g, "\n") : inner.replace(/''/g, "'");
  }
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    return inner === "" ? [] : splitTopLevel(inner, ",").map((x) => parseYamlScalar(x));
  }
  if (s.startsWith("{") && s.endsWith("}")) {
    const inner = s.slice(1, -1).trim();
    const obj = {};
    if (inner !== "") {
      for (const part of splitTopLevel(inner, ",")) {
        const idx = part.indexOf(":");
        if (idx === -1) continue;
        obj[String(parseYamlScalar(part.slice(0, idx)))] = parseYamlScalar(part.slice(idx + 1));
      }
    }
    return obj;
  }
  if (/^(true|yes)$/i.test(s)) return true;
  if (/^(false|no)$/i.test(s)) return false;
  if (/^(null|~)$/i.test(s)) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function findKeyColon(s) {
  let inS = false;
  let inD = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (c === ":" && !inS && !inD && (i === s.length - 1 || /\s/.test(s[i + 1]))) return i;
  }
  return -1;
}

/**
 * Parses a small, common subset of YAML: nested maps, lists of scalars, lists of maps,
 * inline [a, b] lists and {k: v} maps, quoted or plain scalars, numbers, booleans, comments.
 * Anchors, block scalars and multiple documents are not supported.
 */
export function parseYaml(text) {
  const lines = [];
  String(text)
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .forEach((raw, n) => {
      if (/^\s*\t/.test(raw)) throw new Error(`YAML line ${n + 1}: tabs are not allowed for indentation`);
      const stripped = stripYamlComment(raw).replace(/\s+$/, "");
      if (stripped.trim() === "" || stripped.trim() === "---" || stripped.trim() === "...") return;
      lines.push({ indent: stripped.match(/^ */)[0].length, text: stripped.trim(), n: n + 1 });
    });

  let pos = 0;
  function parseBlock(indent) {
    if (pos >= lines.length) return null;
    return lines[pos].text.startsWith("- ") || lines[pos].text === "-" ? parseList(indent) : parseMap(indent);
  }
  function parseList(indent) {
    const arr = [];
    while (pos < lines.length && lines[pos].indent === indent && (lines[pos].text.startsWith("- ") || lines[pos].text === "-")) {
      const item = lines[pos].text === "-" ? "" : lines[pos].text.slice(2).trim();
      pos++;
      if (item === "") {
        if (pos < lines.length && lines[pos].indent > indent) arr.push(parseBlock(lines[pos].indent));
        else arr.push(null);
      } else if (findKeyColon(item) !== -1 && !item.startsWith("[") && !item.startsWith("{") && !item.startsWith('"') && !item.startsWith("'")) {
        const childIndent = indent + 2;
        lines.splice(pos, 0, { indent: childIndent, text: item, n: lines[pos - 1].n });
        arr.push(parseMap(childIndent));
      } else {
        arr.push(parseYamlScalar(item));
      }
    }
    return arr;
  }
  function parseMap(indent) {
    const obj = {};
    while (pos < lines.length && lines[pos].indent === indent) {
      const line = lines[pos];
      if (line.text.startsWith("- ") || line.text === "-") break;
      const idx = findKeyColon(line.text);
      if (idx === -1) throw new Error(`YAML line ${line.n}: expected "key: value"`);
      const key = String(parseYamlScalar(line.text.slice(0, idx)));
      const rest = line.text.slice(idx + 1).trim();
      pos++;
      if (rest !== "") {
        obj[key] = parseYamlScalar(rest);
      } else if (
        pos < lines.length &&
        (lines[pos].indent > indent || (lines[pos].indent === indent && (lines[pos].text.startsWith("- ") || lines[pos].text === "-")))
      ) {
        obj[key] = lines[pos].indent === indent ? parseList(indent) : parseBlock(lines[pos].indent);
      } else {
        obj[key] = null;
      }
    }
    if (pos < lines.length && lines[pos].indent > indent) {
      throw new Error(`YAML line ${lines[pos].n}: unexpected indentation`);
    }
    return obj;
  }
  if (lines.length === 0) return {};
  const result = parseBlock(lines[0].indent);
  if (pos < lines.length) throw new Error(`YAML line ${lines[pos].n}: unexpected indentation`);
  return result;
}

// ---------- ICP ----------

export const DEFAULT_WEIGHTS = { title: 40, company_size: 15, industry: 15, location: 15, contact: 15 };

function toList(v) {
  if (v === null || v === undefined || v === "") return [];
  if (Array.isArray(v)) return v.filter((x) => x !== null && x !== undefined && String(x).trim() !== "").map((x) => String(x).trim());
  return String(v)
    .split(/[,;|]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function section(obj, ...names) {
  for (const n of names) {
    if (obj && Object.prototype.hasOwnProperty.call(obj, n) && obj[n] !== null && obj[n] !== undefined) return obj[n];
  }
  return undefined;
}

function includeExclude(v) {
  if (v === undefined || v === null) return { include: [], exclude: [] };
  if (Array.isArray(v) || typeof v === "string") return { include: toList(v), exclude: [] };
  return { include: toList(section(v, "include", "any")), exclude: toList(section(v, "exclude", "not")) };
}

/** Normalizes an ICP definition (object, YAML text, or JSON text) into a canonical rule set. */
export function parseIcp(input) {
  let raw = input;
  if (typeof input === "string") {
    const t = input.trim();
    if (t === "") raw = {};
    else if (t.startsWith("{")) {
      try {
        raw = JSON.parse(t);
      } catch (err) {
        throw new Error(`invalid ICP JSON: ${err.message}`);
      }
    } else if (t.startsWith("[")) throw new Error("ICP must be a mapping of rules");
    else raw = parseYaml(t);
  }
  if (raw === null || raw === undefined) raw = {};
  if (Array.isArray(raw)) throw new Error("ICP must be a mapping of rules");
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("ICP must be a mapping of rules");

  const titles = includeExclude(section(raw, "titles", "title", "job_titles"));
  const industries = includeExclude(section(raw, "industries", "industry"));
  const locations = includeExclude(section(raw, "locations", "location", "geos", "geo", "countries"));

  const sizeRaw = section(raw, "company_size", "companySize", "employees", "size");
  let size = null;
  if (sizeRaw !== undefined && sizeRaw !== null) {
    if (typeof sizeRaw === "object" && !Array.isArray(sizeRaw)) {
      const min = section(sizeRaw, "min");
      const max = section(sizeRaw, "max");
      size = {
        min: min === undefined || min === null ? 0 : Number(min),
        max: max === undefined || max === null ? Infinity : Number(max),
      };
    } else {
      size = parseSize(sizeRaw);
    }
    if (size && (Number.isNaN(size.min) || Number.isNaN(size.max))) throw new Error("company_size min/max must be numbers");
  }

  const weightsRaw = section(raw, "weights") || {};
  const weights = { ...DEFAULT_WEIGHTS };
  for (const [k, v] of Object.entries(weightsRaw)) {
    const kk = keyOf(k);
    const key = kk === "geo" || kk === "locations" ? "location" : kk === "titles" ? "title" : kk === "industries" ? "industry" : kk;
    if (key in weights) {
      const n = Number(v);
      if (Number.isNaN(n) || n < 0) throw new Error(`weights.${k} must be a non-negative number`);
      weights[key] = n;
    }
  }

  const minScoreRaw = section(raw, "min_score", "minScore");
  return {
    name: section(raw, "name") ? String(section(raw, "name")) : "",
    titles,
    industries,
    locations,
    company_size: size,
    exclude_domains: toList(section(raw, "exclude_domains", "excluded_domains")).map(normalizeDomain).filter(Boolean),
    exclude_companies: toList(section(raw, "exclude_companies", "excluded_companies")).map((s) => s.toLowerCase()),
    weights,
    min_score: minScoreRaw === undefined || minScoreRaw === null ? null : Number(minScoreRaw),
    require_contact: Boolean(section(raw, "require_contact", "requireContact")),
  };
}

export function loadIcp(path) {
  if (!existsSync(path)) throw new Error(`ICP file not found: ${path}`);
  return parseIcp(readFileSync(path, "utf8"));
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Case-insensitive keyword match on word boundaries (so "cto" does not match "director"). */
export function keywordMatch(text, keyword) {
  const t = String(text || "").toLowerCase();
  const k = String(keyword || "").toLowerCase().trim();
  if (!k) return false;
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(k)}($|[^a-z0-9])`, "i");
  return re.test(t);
}

function anyKeyword(text, list) {
  return list.find((k) => keywordMatch(text, k)) || null;
}

// ---------- Suppression ----------

/** Loads a suppression list: one email, domain, LinkedIn URL, or LinkedIn slug per line. Lines starting with # are comments. */
export function parseSuppression(text) {
  const entries = { emails: new Set(), domains: new Set(), linkedin: new Set(), count: 0 };
  for (const line of String(text || "").split(/\r?\n/)) {
    const v = line.trim();
    if (!v || v.startsWith("#")) continue;
    entries.count++;
    if (/linkedin\.com/i.test(v)) {
      const slug = linkedinSlug(v);
      entries.linkedin.add(slug || normalizeLinkedinUrl(v));
    } else if (v.includes("@") && !v.startsWith("@")) {
      entries.emails.add(normalizeEmail(v));
    } else if (v.startsWith("@")) {
      entries.domains.add(normalizeDomain(v.slice(1)));
    } else if (v.includes(".")) {
      entries.domains.add(normalizeDomain(v));
    } else {
      entries.linkedin.add(v.toLowerCase());
    }
  }
  return entries;
}

export function loadSuppression(path) {
  if (!path) return parseSuppression("");
  if (!existsSync(path)) throw new Error(`suppression file not found: ${path}`);
  return parseSuppression(readFileSync(path, "utf8"));
}

/** Returns a reason string if the lead or draft is suppressed, otherwise null. */
export function suppressionMatch(record, suppression) {
  if (!suppression) return null;
  const email = normalizeEmail(getField(record, "email"));
  const li = getField(record, "linkedin_url");
  const slug = li ? linkedinSlug(li) : "";
  const domain = normalizeDomain(getField(record, "domain")) || emailDomain(email);
  if (email && suppression.emails.has(email)) return `email ${email} is on the suppression list`;
  if (slug && suppression.linkedin.has(slug)) return `LinkedIn profile ${slug} is on the suppression list`;
  if (domain && suppression.domains.has(domain)) return `domain ${domain} is on the suppression list`;
  if (email && suppression.domains.has(emailDomain(email)) && domain !== emailDomain(email)) {
    return `domain ${emailDomain(email)} is on the suppression list`;
  }
  return null;
}

// ---------- Scoring ----------

function fmtSize(s) {
  return `${s.min}-${s.max === Infinity ? "any" : s.max}`;
}

function scoreOne(record, icp, suppression) {
  const reasons = [];
  const exclusions = [];
  const title = getField(record, "title");
  const industry = getField(record, "industry");
  const location = getField(record, "location");
  const company = getField(record, "company");
  const email = normalizeEmail(getField(record, "email"));
  const linkedin = normalizeLinkedinUrl(getField(record, "linkedin_url"));
  const domain = normalizeDomain(getField(record, "domain")) || emailDomain(email);
  const size = parseSize(getField(record, "company_size"));

  let earned = 0;
  let possible = 0;
  const w = icp.weights;

  if (icp.titles.include.length || icp.titles.exclude.length) {
    possible += w.title;
    const ex = anyKeyword(title, icp.titles.exclude);
    if (ex) exclusions.push(`title contains excluded keyword "${ex}"`);
    if (icp.titles.include.length) {
      const hit = anyKeyword(title, icp.titles.include);
      if (hit) {
        earned += w.title;
        reasons.push(`+${w.title} title matches "${hit}"`);
      } else {
        reasons.push(`+0 title "${title || "(missing)"}" matches no included title`);
      }
    } else if (!ex) {
      earned += w.title;
      reasons.push(`+${w.title} title not excluded`);
    }
  }

  if (icp.company_size) {
    possible += w.company_size;
    if (!size) {
      reasons.push(`+0 company size missing or unreadable`);
    } else if (size.max >= icp.company_size.min && size.min <= icp.company_size.max) {
      earned += w.company_size;
      reasons.push(`+${w.company_size} company size within ${fmtSize(icp.company_size)}`);
    } else {
      reasons.push(`+0 company size outside ${fmtSize(icp.company_size)}`);
    }
  }

  if (icp.industries.include.length || icp.industries.exclude.length) {
    possible += w.industry;
    const ex = anyKeyword(industry, icp.industries.exclude);
    if (ex) exclusions.push(`industry contains excluded keyword "${ex}"`);
    if (icp.industries.include.length) {
      const hit = anyKeyword(industry, icp.industries.include);
      if (hit) {
        earned += w.industry;
        reasons.push(`+${w.industry} industry matches "${hit}"`);
      } else {
        reasons.push(`+0 industry "${industry || "(missing)"}" matches no included industry`);
      }
    } else if (!ex) {
      earned += w.industry;
      reasons.push(`+${w.industry} industry not excluded`);
    }
  }

  if (icp.locations.include.length || icp.locations.exclude.length) {
    possible += w.location;
    const ex = anyKeyword(location, icp.locations.exclude);
    if (ex) exclusions.push(`location contains excluded keyword "${ex}"`);
    if (icp.locations.include.length) {
      const hit = anyKeyword(location, icp.locations.include);
      if (hit) {
        earned += w.location;
        reasons.push(`+${w.location} location matches "${hit}"`);
      } else {
        reasons.push(`+0 location "${location || "(missing)"}" matches no included location`);
      }
    } else if (!ex) {
      earned += w.location;
      reasons.push(`+${w.location} location not excluded`);
    }
  }

  possible += w.contact;
  const hasEmail = Boolean(email && isValidEmail(email));
  const hasLinkedin = /linkedin\.com\//.test(linkedin);
  if (hasEmail || hasLinkedin) {
    earned += w.contact;
    reasons.push(`+${w.contact} has ${[hasEmail ? "valid email" : null, hasLinkedin ? "LinkedIn URL" : null].filter(Boolean).join(" and ")}`);
  } else {
    reasons.push(`+0 no valid email or LinkedIn URL`);
    if (icp.require_contact) exclusions.push("no valid email or LinkedIn URL (require_contact)");
  }
  if (email && !isValidEmail(email)) reasons.push(`warning: email "${email}" looks invalid`);

  if (domain && icp.exclude_domains.some((d) => domain === d || domain.endsWith("." + d))) {
    exclusions.push(`domain ${domain} is excluded`);
  }
  const companyLower = company.toLowerCase();
  const exCompany = icp.exclude_companies.find((c) => companyLower && (companyLower === c || keywordMatch(companyLower, c)));
  if (exCompany) exclusions.push(`company "${company}" is excluded`);
  const sup = suppressionMatch({ ...record, email, linkedin_url: linkedin, domain }, suppression);
  if (sup) exclusions.push(sup);

  const score = possible > 0 ? Math.round((earned / possible) * 100) : 0;
  return { score, reasons, exclusions, normalized: { email, linkedin_url: linkedin, domain } };
}

function dedupeKey(record) {
  const li = normalizeLinkedinUrl(getField(record, "linkedin_url"));
  if (li) return "li:" + li;
  const email = normalizeEmail(getField(record, "email"));
  if (email) return "em:" + email;
  const name = (getField(record, "full_name") || `${getField(record, "first_name")} ${getField(record, "last_name")}`).trim().toLowerCase();
  const company = (getField(record, "company") || normalizeDomain(getField(record, "domain"))).toLowerCase();
  if (name && company) return "nc:" + name + "|" + company;
  return null;
}

/**
 * Scores, normalizes, deduplicates and filters leads against an ICP.
 * options: { icp, suppression, minScore, dedupe = true }
 * Returns { leads, excluded, duplicates, summary }.
 */
export function scoreLeads(records, options = {}) {
  const icp = options.icp && options.icp.weights && options.icp.titles ? options.icp : parseIcp(options.icp || {});
  const suppression = options.suppression || null;
  const minScore = options.minScore !== undefined && options.minScore !== null ? Number(options.minScore) : icp.min_score;
  if (minScore !== null && minScore !== undefined && Number.isNaN(Number(minScore))) throw new Error("minScore must be a number");
  const dedupe = options.dedupe !== false;

  const seen = new Map();
  const scored = [];
  const duplicates = [];
  records.forEach((rec, index) => {
    const r = scoreOne(rec, icp, suppression);
    const out = { ...rec };
    if (r.normalized.email) out.email = r.normalized.email;
    if (r.normalized.linkedin_url) out.linkedin_url = r.normalized.linkedin_url;
    if (r.normalized.domain && !getField(rec, "domain")) out.domain = r.normalized.domain;
    out.icp_score = r.exclusions.length ? 0 : r.score;
    out.icp_status = r.exclusions.length
      ? "excluded"
      : minScore !== null && minScore !== undefined && r.score < minScore
        ? "below_min"
        : "qualified";
    out.icp_reasons = [...r.exclusions.map((e) => `excluded: ${e}`), ...r.reasons].join(" | ");
    out._row = index + 1;

    if (dedupe) {
      const key = dedupeKey(out);
      if (key) {
        if (seen.has(key)) {
          duplicates.push({ ...out, duplicate_of_row: seen.get(key)._row });
          return;
        }
        seen.set(key, out);
      }
    }
    scored.push(out);
  });

  const leads = scored.filter((l) => l.icp_status === "qualified").sort((a, b) => b.icp_score - a.icp_score || a._row - b._row);
  const excluded = scored.filter((l) => l.icp_status !== "qualified");
  const strip = ({ _row, ...rest }) => rest;
  return {
    leads: leads.map(strip),
    excluded: excluded.map(strip),
    duplicates: duplicates.map(strip),
    summary: {
      input: records.length,
      qualified: leads.length,
      excluded: excluded.filter((l) => l.icp_status === "excluded").length,
      below_min: excluded.filter((l) => l.icp_status === "below_min").length,
      duplicates_removed: duplicates.length,
      min_score: minScore ?? null,
    },
  };
}

// ---------- Lint ----------

export const DEFAULT_SPAM_PHRASES = [
  "act now",
  "buy now",
  "click here",
  "100% free",
  "risk free",
  "risk-free",
  "guarantee",
  "guaranteed",
  "limited time",
  "no obligation",
  "once in a lifetime",
  "winner",
  "cash bonus",
  "make money",
  "earn extra cash",
  "double your",
  "this is not spam",
  "dear friend",
  "urgent",
  "exclusive deal",
  "lowest price",
  "free gift",
  "apply now",
  "order now",
  "special promotion",
];

const DRAFT_FIELDS = ["draft", "message", "body", "text", "content", "note"];
const SUBJECT_FIELDS = ["subject", "email_subject"];

function pickFrom(record, names) {
  for (const k of Object.keys(record)) {
    if (names.includes(keyOf(k))) {
      const v = record[k];
      if (v !== undefined && v !== null && String(v).trim() !== "") return String(v);
    }
  }
  return "";
}

export function normalizeChannel(c) {
  const k = String(c || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (!k) return "";
  if (["linkedin-note", "note", "connection", "connection-note", "invite", "linkedin-invite", "linkedin-connection"].includes(k)) return "linkedin-note";
  if (["linkedin-dm", "dm", "linkedin", "linkedin-message"].includes(k)) return "linkedin-dm";
  if (["email", "mail", "gmail"].includes(k)) return "email";
  return k;
}

function openerOf(text, words = 6) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, words)
    .join(" ");
}

/**
 * Deterministic structural checks on outbound drafts.
 * options: { channel, suppression, limits, spamPhrases, openerWords }
 * Returns { results, summary }.
 */
export function lintDrafts(records, options = {}) {
  const defaultChannel = normalizeChannel(options.channel) || "";
  if (defaultChannel && !CHANNELS.includes(defaultChannel)) {
    throw new Error(`unknown channel "${options.channel}" (use ${CHANNELS.join(", ")})`);
  }
  const suppression = options.suppression || null;
  const spam = options.spamPhrases || DEFAULT_SPAM_PHRASES;
  const limits = { ...CHANNEL_LIMITS, ...(options.limits || {}) };
  const openerWords = options.openerWords || 6;

  const prepared = records.map((rec, index) => {
    const body = pickFrom(rec, DRAFT_FIELDS) || (typeof rec.value === "string" ? rec.value : "");
    const subject = pickFrom(rec, SUBJECT_FIELDS);
    const channel = normalizeChannel(pickFrom(rec, ["channel"])) || defaultChannel || (subject ? "email" : "linkedin-dm");
    return { rec, index, body, subject, channel };
  });

  const openerCounts = new Map();
  const bodyCounts = new Map();
  for (const p of prepared) {
    const op = openerOf(p.body, openerWords);
    if (op) openerCounts.set(op, (openerCounts.get(op) || 0) + 1);
    const b = p.body.trim().toLowerCase();
    if (b) bodyCounts.set(b, (bodyCounts.get(b) || 0) + 1);
  }

  const results = prepared.map((p) => {
    const issues = [];
    const add = (severity, rule, message) => issues.push({ severity, rule, message });
    const { rec, body, subject, channel } = p;
    const lim = limits[channel] || {};

    if (!CHANNELS.includes(channel)) add("warning", "unknown-channel", `unknown channel "${channel}"`);
    if (!body.trim()) add("error", "empty", "draft is empty");

    if (lim.maxChars && body.length > lim.maxChars) {
      add("error", "too-long", `${body.length} characters exceeds the ${channel} limit of ${lim.maxChars}`);
    }
    if (lim.maxSubjectChars && subject.length > lim.maxSubjectChars) {
      add("warning", "subject-too-long", `subject is ${subject.length} characters (over ${lim.maxSubjectChars})`);
    }
    if (channel === "email" && !subject.trim()) add("warning", "missing-subject", "email draft has no subject");

    const all = body + "\n" + subject;
    const unresolved = [];
    for (const m of all.matchAll(/\{\{[^}]*\}\}|\{[a-z_][a-z0-9_. ]*\}|\[\[[^\]]*\]\]|<<[^>]*>>|%[A-Z_]+%/gi)) unresolved.push(m[0]);
    for (const m of all.matchAll(/\[([A-Za-z][A-Za-z _-]{1,30})\]/g)) unresolved.push(m[0]);
    if (unresolved.length) add("error", "unresolved-variable", `unresolved placeholders: ${[...new Set(unresolved)].join(", ")}`);

    const lower = all.toLowerCase();
    const spamHits = spam.filter((phrase) => keywordMatch(lower, phrase));
    if (spamHits.length) add("warning", "spam-phrase", `spam trigger phrases: ${spamHits.join(", ")}`);

    const letters = body.replace(/[^A-Za-z]/g, "");
    if (letters.length >= 20) {
      const upper = letters.replace(/[^A-Z]/g, "").length;
      if (upper / letters.length > 0.4) add("warning", "all-caps", "more than 40% of letters are uppercase");
    }
    if (/!{2,}/.test(body)) add("warning", "exclamation", "repeated exclamation marks");
    if ((body.match(/https?:\/\//gi) || []).length > 2) add("warning", "many-links", "more than 2 links");

    const b = body.trim().toLowerCase();
    const identical = b && bodyCounts.get(b) > 1;
    if (identical) add("warning", "duplicate-draft", `identical draft appears ${bodyCounts.get(b)} times`);
    const op = openerOf(body, openerWords);
    if (op && openerCounts.get(op) > 1 && !identical) {
      add("warning", "duplicate-opener", `same opening "${op}" is used in ${openerCounts.get(op)} drafts`);
    }

    const sup = suppressionMatch(rec, suppression);
    if (sup) add("error", "suppressed", sup);

    const first = getField(rec, "first_name") || getField(rec, "full_name").split(/\s+/)[0] || "";
    const company = getField(rec, "company");
    if (body.trim() && (first || company)) {
      const mentionsFirst = first && keywordMatch(body, first);
      const mentionsCompany = company && body.toLowerCase().includes(company.toLowerCase());
      if (!mentionsFirst && !mentionsCompany) {
        add("warning", "no-personalization", `draft mentions neither first name${first ? ` (${first})` : ""} nor company${company ? ` (${company})` : ""}`);
      }
    }

    const errors = issues.filter((i) => i.severity === "error").length;
    const warnings = issues.filter((i) => i.severity === "warning").length;
    const out = {
      row: p.index + 1,
      channel,
      chars: body.length,
      status: errors ? "fail" : warnings ? "warn" : "pass",
      errors,
      warnings,
      issues,
    };
    if (rec.id !== undefined) out.id = rec.id;
    return out;
  });

  return {
    results,
    summary: {
      drafts: results.length,
      pass: results.filter((r) => r.status === "pass").length,
      warn: results.filter((r) => r.status === "warn").length,
      fail: results.filter((r) => r.status === "fail").length,
    },
  };
}

// ---------- Local approval queue ----------

const QUEUE_STATUSES = ["pending", "approved", "rejected"];

function nowIso() {
  return new Date().toISOString();
}

/**
 * Local human-in-the-loop approval queue stored in a JSON file. No native dependencies.
 */
export class LocalQueue {
  constructor(path = LOCAL_FILES.queue) {
    this.path = resolve(path);
    this.data = { version: 1, next_id: 1, items: [] };
  }

  load() {
    if (existsSync(this.path)) {
      const text = readFileSync(this.path, "utf8").trim();
      if (text) {
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch (err) {
          throw new Error(`invalid JSON in queue ${this.path}: ${err.message}`);
        }
        const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed.items) ? parsed.items : [];
        const maxId = items.reduce((m, it) => Math.max(m, Number(it.id) || 0), 0);
        this.data = {
          version: 1,
          next_id: Array.isArray(parsed) ? maxId + 1 : Math.max(Number(parsed.next_id) || 1, maxId + 1),
          items,
        };
      }
    }
    return this;
  }

  save() {
    mkdirSync(resolve(this.path, ".."), { recursive: true });
    const tmp = this.path + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.data, null, 2) + "\n");
    renameSync(tmp, this.path);
    return this;
  }

  get items() {
    return this.data.items;
  }

  add(entry = {}) {
    const status = entry.status || "pending";
    if (!QUEUE_STATUSES.includes(status)) throw new Error(`invalid status "${status}"`);
    const item = {
      id: this.data.next_id++,
      status,
      channel: normalizeChannel(entry.channel) || "",
      lead: entry.lead && typeof entry.lead === "object" ? entry.lead : {},
      draft: entry.draft !== undefined && entry.draft !== null ? String(entry.draft) : "",
      subject: entry.subject !== undefined && entry.subject !== null ? String(entry.subject) : "",
      note: entry.note !== undefined && entry.note !== null ? String(entry.note) : "",
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    this.data.items.push(item);
    return item;
  }

  /** Adds many rows (for example scored leads or drafts). Recognizes draft/message/body and channel columns. */
  addRows(rows, defaults = {}) {
    return rows.map((row) => {
      const draft = pickFrom(row, DRAFT_FIELDS);
      const subject = pickFrom(row, SUBJECT_FIELDS);
      const channel = pickFrom(row, ["channel"]) || defaults.channel || "";
      const lead = {};
      for (const [k, v] of Object.entries(row)) {
        const kk = keyOf(k);
        if (DRAFT_FIELDS.includes(kk) || SUBJECT_FIELDS.includes(kk) || kk === "channel") continue;
        lead[k] = v;
      }
      return this.add({ lead, draft: draft || defaults.draft || "", subject, channel });
    });
  }

  get(id) {
    const n = Number(id);
    const item = this.data.items.find((it) => Number(it.id) === n);
    if (!item) throw new Error(`queue item ${id} not found`);
    return item;
  }

  setStatus(ids, status, note) {
    if (!QUEUE_STATUSES.includes(status)) throw new Error(`invalid status "${status}"`);
    return ids.map((id) => {
      const item = this.get(id);
      item.status = status;
      if (note !== undefined) item.note = String(note);
      item.updated_at = nowIso();
      return item;
    });
  }

  edit(id, changes = {}) {
    const item = this.get(id);
    for (const [k, v] of Object.entries(changes)) {
      if (v === undefined) continue;
      if (k === "draft") item.draft = String(v);
      else if (k === "subject") item.subject = String(v);
      else if (k === "note") item.note = String(v);
      else if (k === "channel") item.channel = normalizeChannel(v);
      else if (k === "status") {
        if (!QUEUE_STATUSES.includes(v)) throw new Error(`invalid status "${v}"`);
        item.status = v;
      } else {
        item.lead = item.lead || {};
        item.lead[k] = v;
      }
    }
    item.updated_at = nowIso();
    return item;
  }

  list(status) {
    if (!status || status === "all") return [...this.data.items];
    if (!QUEUE_STATUSES.includes(status)) throw new Error(`invalid status "${status}" (use pending, approved, rejected, all)`);
    return this.data.items.filter((it) => it.status === status);
  }

  counts() {
    const c = { total: this.data.items.length, pending: 0, approved: 0, rejected: 0 };
    for (const it of this.data.items) if (c[it.status] !== undefined) c[it.status]++;
    return c;
  }

  /** Flattens items into rows for export. */
  static toRows(items) {
    return items.map((it) => ({
      queue_id: it.id,
      status: it.status,
      channel: it.channel || "",
      ...(it.lead || {}),
      subject: it.subject || "",
      draft: it.draft || "",
      note: it.note || "",
    }));
  }

  export(path, { status = "approved", format } = {}) {
    const rows = LocalQueue.toRows(this.list(status));
    const fmt = writeTable(path, rows, format);
    return { path, format: fmt, count: rows.length };
  }
}

// ---------- Scaffold ----------

export const SAMPLE_ICP = `# traxy local ICP definition (edit to fit your ideal customer)
# Rules are plain keyword and range checks. Scoring is deterministic and explained per lead.
name: example b2b saas icp

titles:
  include:
    - founder
    - co-founder
    - ceo
    - head of growth
    - vp sales
    - head of marketing
    - cmo
  exclude:
    - intern
    - student
    - assistant

company_size:
  min: 11
  max: 500

industries:
  include:
    - software
    - saas
    - internet
    - marketing
  exclude:
    - staffing

locations:
  include:
    - united states
    - canada
    - united kingdom
  exclude: []

# Domains and companies to always exclude (competitors, customers, your own company)
exclude_domains:
  - competitor.example
exclude_companies:
  - Competitor Inc

# Optional: points per criterion (defaults shown). The final score is scaled to 0-100.
weights:
  title: 40
  company_size: 15
  industry: 15
  location: 15
  contact: 15

# Optional: minimum score to count as qualified
min_score: 60
`;

export const SAMPLE_LEADS = `first_name,last_name,title,company,domain,industry,company_size,location,linkedin_url,email
Ava,Stone,Co-Founder & CEO,Northwind Analytics,northwind.example,Software,51-200,United States,https://www.linkedin.com/in/ava-stone-example/?trk=sample,Ava.Stone@Northwind.example
Liam,Park,Head of Growth,Bluebird SaaS,bluebird.example,SaaS,11-50,Canada,linkedin.com/in/liam-park-example,
Mia,Chen,VP Sales,Contoso Cloud,contoso.example,Internet,201-500,United Kingdom,https://uk.linkedin.com/in/mia-chen-example,
Noah,Diaz,Marketing Intern,Contoso Cloud,contoso.example,Internet,201-500,United States,https://www.linkedin.com/in/noah-diaz-example,noah@contoso.example
Emma,Brown,CEO,Competitor Labs,competitor.example,Software,11-50,United States,https://www.linkedin.com/in/emma-brown-example,emma@competitor.example
Olivia,Kim,Founder,Tiny Tools,tinytools.example,Software,1-10,Germany,https://www.linkedin.com/in/olivia-kim-example,olivia@tinytools.example
Ava,Stone,Co-Founder & CEO,Northwind Analytics,northwind.example,Software,51-200,United States,http://linkedin.com/in/Ava-Stone-Example/,ava.stone@northwind.example
Ethan,Ross,Head of Marketing,Opted Out Ltd,optedout.example,Marketing,51-200,United Kingdom,https://www.linkedin.com/in/ethan-ross-example,ethan@optedout.example
Sophia,Lee,Director of Sales,Globex Media,globex.example,Marketing,501-1000,United States,,sophia@globex.example
`;

export const SAMPLE_SUPPRESSION = `# One email, domain, or LinkedIn profile URL per line. Lines starting with # are comments.
# People and companies that opted out, current customers, or anyone you must not contact.
optedout.example
`;

export const SAMPLE_QUEUE = { version: 1, next_id: 1, items: [] };

export const SAMPLE_DRAFTS = [
  {
    id: 1,
    channel: "linkedin-note",
    first_name: "Ava",
    company: "Northwind Analytics",
    linkedin_url: "https://www.linkedin.com/in/ava-stone-example",
    draft: "Hi Ava, enjoyed your recent posts on analytics for SaaS teams. Would be glad to connect.",
  },
  {
    id: 2,
    channel: "linkedin-note",
    first_name: "Liam",
    company: "Bluebird SaaS",
    linkedin_url: "https://www.linkedin.com/in/liam-park-example",
    draft:
      "Hi {{first_name}}, I help companies like [company] grow. ACT NOW and get a guaranteed meeting this week! Limited time offer for growth leaders, plus a free gift when you reply to this connection request today.",
  },
  {
    id: 3,
    channel: "email",
    first_name: "Mia",
    company: "Contoso Cloud",
    email: "mia@contoso.example",
    subject: "Quick question about Contoso Cloud",
    draft: "Hi Mia, saw that Contoso Cloud is hiring. Curious how your team finds accounts that are already interested.",
  },
  {
    id: 4,
    channel: "linkedin-note",
    first_name: "Ethan",
    company: "Opted Out Ltd",
    email: "ethan@optedout.example",
    draft: "Hi Ethan, enjoyed your recent posts on analytics for SaaS teams. Would be glad to connect.",
  },
];

/** Creates a local outbound workspace. Returns { dir, created, skipped }. */
export function scaffoldWorkspace(dir = ".", { force = false } = {}) {
  const target = resolve(dir);
  mkdirSync(target, { recursive: true });
  const files = [
    [LOCAL_FILES.icp, SAMPLE_ICP],
    [LOCAL_FILES.leads, SAMPLE_LEADS],
    [LOCAL_FILES.queue, JSON.stringify(SAMPLE_QUEUE, null, 2) + "\n"],
    [LOCAL_FILES.suppression, SAMPLE_SUPPRESSION],
    ["drafts.json", JSON.stringify(SAMPLE_DRAFTS, null, 2) + "\n"],
    [
      ".gitignore",
      "# traxy local workspace: keep lead data out of git by default\nleads*.csv\nscored*.csv\nqueue.json\napproved.*\nsuppression.txt\n",
    ],
  ];
  const created = [];
  const skipped = [];
  for (const [name, content] of files) {
    const p = join(target, name);
    if (existsSync(p) && !force) {
      skipped.push(name);
      continue;
    }
    writeFileSync(p, content);
    created.push(name);
  }
  return { dir: target, created, skipped };
}
