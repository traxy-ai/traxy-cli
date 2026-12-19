// CLI handlers for traxy local mode (v1.2.0). Everything here runs offline, except
// "traxy local push", which hands approved LinkedIn profile URLs to traxy Cloud.

import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import {
  CHANNELS,
  LOCAL_FILES,
  LocalQueue,
  lintDrafts,
  loadIcp,
  loadSuppression,
  readTable,
  scaffoldWorkspace,
  scoreLeads,
  writeTable,
} from "./local.js";

export const INIT_HELP = `Usage: traxy init [--dir <path>] [--force] [--json]

Scaffolds a local outbound workspace. No account or sign-in required.

Files created:
  icp.yaml          Your ideal customer profile as plain keyword and range rules
  leads.csv         Sample leads (fictional example data)
  drafts.json       Sample outbound drafts for "traxy local lint"
  queue.json        Local approval queue (starts empty)
  suppression.txt   Emails, domains, or LinkedIn URLs you must not contact
  .gitignore        Keeps lead data out of git by default

Options:
  --dir <path>      Directory to create (default: current directory)
  --force           Overwrite existing files
  --json            Print the result as JSON
`;

export const LOCAL_HELP = `Usage: traxy local <command> [options]

Local mode is free, MIT-licensed, and runs offline on files you already have.
It never contacts traxy Cloud, except "traxy local push".

Commands:
  score <leads.csv|json>    Score, filter, normalize, and dedupe leads against icp.yaml
  lint <drafts.json|csv>    Check outbound drafts for structural problems
  queue [action]            Local approval queue: add, list, approve, reject, edit, export
  review [action]           Same as queue; with no action, reviews pending items interactively in a terminal
  push                      Add approved leads to traxy Cloud by LinkedIn URL (needs traxy login)

Run "traxy local <command> --help" for the options of one command.
Start with "traxy init" to create a workspace with sample files.
`;

const SCORE_HELP = `Usage: traxy local score <leads.csv|leads.json> [options]

Deterministic ICP scoring against icp.yaml. Normalizes LinkedIn URLs and emails,
removes duplicates, checks the suppression list, and explains every score.

Options:
  --icp <file>          ICP rules (default: icp.yaml in --dir or the current directory)
  --suppression <file>  Suppression list (default: suppression.txt if it exists)
  --no-suppression      Do not apply any suppression list
  --min-score <0-100>   Minimum score to qualify (default: min_score in icp.yaml, else 0)
  --out <file>          Write qualified leads to .csv or .json (default: print to stdout)
  --all                 With --out or --json, include excluded and below-minimum leads
  --keep-duplicates     Do not remove duplicate leads
  --dir <path>          Workspace directory for default file names
  --json                Print { summary, leads, excluded, duplicates } as JSON
`;

const LINT_HELP = `Usage: traxy local lint <drafts.json|drafts.csv> [options]

Deterministic checks: channel length limits (300 characters for LinkedIn connection
notes), unresolved {{variables}} or [placeholders], common spam trigger phrases,
identical drafts and repeated openers, suppression list matches, missing email
subjects, and drafts that mention neither the lead's first name nor company.

Draft rows use a draft, message, or body column, plus optional channel, subject,
first_name, company, email, and linkedin_url columns.

Options:
  --channel <name>      Default channel: ${CHANNELS.join(", ")} (a row's own channel wins)
  --suppression <file>  Suppression list (default: suppression.txt if it exists)
  --no-suppression      Do not apply any suppression list
  --dir <path>          Workspace directory for default file names
  --json                Print { summary, results } as JSON

Exit code: 0 when no draft fails, 1 when at least one draft has an error.
`;

const QUEUE_HELP = `Usage: traxy local queue <action> [options]      (alias: traxy local review)

Local human-in-the-loop approval queue stored in queue.json.

Actions:
  add <file.csv|json>       Add leads or drafts to the queue as pending
  add --stdin               Add rows from JSON on stdin
  list [--status <s>]       List items (pending, approved, rejected, all; default: all)
  approve <id...>           Mark items approved (or --all-pending)
  reject <id...>            Mark items rejected (or --all-pending)
  reopen <id...>            Move items back to pending
  edit <id> [--draft <text>] [--subject <text>] [--channel <c>] [--note <text>] [--set key=value]
  export [--out <file>] [--status <s>] [--format csv|json]   Export items (default: approved to approved.csv)
  review                    Review pending items one by one (interactive terminal only)

Options:
  --queue <file>        Queue file (default: queue.json in --dir or the current directory)
  --dir <path>          Workspace directory
  --note <text>         Note stored with approve or reject
  --json                Print JSON output

With no action, "queue" lists items and "review" starts interactive review when
stdin and stdout are terminals (otherwise it lists pending items).
`;

const PUSH_HELP = `Usage: traxy local push [options]

Bridge from the local queue to traxy Cloud. Takes approved queue items that have a
LinkedIn profile URL and calls the live traxy MCP tool traxy_add_lead, so those
people become leads in your traxy workspace. Nothing is sent to anyone by this command.

By default this is a dry run: it prints what would be pushed. Pass --confirm to push.

Options:
  --confirm             Actually call traxy Cloud (requires "traxy login" or a token)
  --list-name <name>    Lead list name in traxy
  --queue <file>        Queue file (default: queue.json)
  --dir <path>          Workspace directory
  --workspace <uuid>    traxy workspace ID
  --json                Print JSON output

Then use "traxy campaigns add-leads" to add those leads to a campaign draft.
`;

class LocalCliError extends Error {}

function parseLocalArgs(argv, spec) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") {
      opts.help = true;
      continue;
    }
    if (a.startsWith("--")) {
      let name = a.slice(2);
      let value;
      const eq = name.indexOf("=");
      if (eq !== -1) {
        value = name.slice(eq + 1);
        name = name.slice(0, eq);
      }
      const kind = spec[name];
      if (!kind) throw new LocalCliError(`unknown option "--${name}"`);
      if (kind === "boolean") {
        opts[name] = true;
      } else if (kind === "multi") {
        if (value === undefined) value = argv[++i];
        if (value === undefined) throw new LocalCliError(`--${name} requires a value`);
        (opts[name] ||= []).push(value);
      } else {
        if (value === undefined) value = argv[++i];
        if (value === undefined) throw new LocalCliError(`--${name} requires a value`);
        opts[name] = value;
      }
    } else {
      opts._.push(a);
    }
  }
  return opts;
}

function out(text) {
  process.stdout.write(text.endsWith("\n") ? text : text + "\n");
}

function json(data) {
  process.stdout.write(JSON.stringify(data, null, 2) + "\n");
}

function workspaceDir(opts) {
  return resolve(opts.dir || ".");
}

function defaultPath(opts, explicit, name) {
  return explicit ? resolve(explicit) : join(workspaceDir(opts), name);
}

function resolveSuppression(opts) {
  if (opts["no-suppression"]) return null;
  if (opts.suppression) return loadSuppression(resolve(opts.suppression));
  const p = join(workspaceDir(opts), LOCAL_FILES.suppression);
  return existsSync(p) ? loadSuppression(p) : null;
}


/** Resolves an input file: as given, or relative to --dir when it does not exist in the current directory. */
function resolveInput(opts, file) {
  const direct = resolve(file);
  if (existsSync(direct) || !opts.dir || file.startsWith("/")) return direct;
  const inDir = resolve(opts.dir, file);
  return existsSync(inDir) ? inDir : direct;
}

function truncate(s, n) {
  const t = String(s || "").replace(/\s+/g, " ");
  return t.length > n ? t.slice(0, n - 3) + "..." : t;
}

function leadLabel(lead) {
  const name = [lead.first_name, lead.last_name].filter(Boolean).join(" ") || lead.name || lead.full_name || "";
  return [name, lead.company].filter(Boolean).join(", ") || lead.email || lead.linkedin_url || "(no name)";
}

export function runInit(argv) {
  const opts = parseLocalArgs(argv, { dir: "string", force: "boolean", json: "boolean" });
  if (opts.help) {
    out(INIT_HELP);
    return 0;
  }
  if (opts._.length) throw new LocalCliError(`unexpected argument "${opts._[0]}"`);
  const res = scaffoldWorkspace(opts.dir || ".", { force: Boolean(opts.force) });
  if (opts.json) {
    json(res);
    return 0;
  }
  out(`traxy local workspace: ${res.dir}`);
  if (res.created.length) out(`Created: ${res.created.join(", ")}`);
  if (res.skipped.length) out(`Kept existing (use --force to overwrite): ${res.skipped.join(", ")}`);
  out(`
Next steps (no account needed):
  traxy local score leads.csv
  traxy local lint drafts.json
  traxy local queue add leads.csv
  traxy local review

When you need fresh ICP leads, intent signals, or managed LinkedIn and email sending:
  traxy login`);
  return 0;
}

function printScoreSummary(s) {
  out(
    `Scored ${s.input} leads: ${s.qualified} qualified, ${s.excluded} excluded, ${s.below_min} below minimum` +
      `${s.min_score !== null ? ` (${s.min_score})` : ""}, ${s.duplicates_removed} duplicates removed`
  );
}

function runScore(argv) {
  const opts = parseLocalArgs(argv, {
    icp: "string",
    suppression: "string",
    "no-suppression": "boolean",
    "min-score": "string",
    out: "string",
    all: "boolean",
    "keep-duplicates": "boolean",
    dir: "string",
    json: "boolean",
  });
  if (opts.help) {
    out(SCORE_HELP);
    return 0;
  }
  const file = opts._[0];
  if (!file) throw new LocalCliError("score requires a leads file, e.g. traxy local score leads.csv");
  if (opts._.length > 1) throw new LocalCliError(`unexpected argument "${opts._[1]}"`);
  const icpPath = defaultPath(opts, opts.icp, LOCAL_FILES.icp);
  if (!opts.icp && !existsSync(icpPath)) {
    throw new LocalCliError(`no ICP file found at ${icpPath}. Run "traxy init" or pass --icp <file>`);
  }
  const icp = loadIcp(icpPath);
  let minScore;
  if (opts["min-score"] !== undefined) {
    minScore = Number(opts["min-score"]);
    if (Number.isNaN(minScore) || minScore < 0 || minScore > 100) throw new LocalCliError("--min-score must be a number from 0 to 100");
  }
  const records = readTable(resolveInput(opts, file));
  const result = scoreLeads(records, {
    icp,
    suppression: resolveSuppression(opts),
    minScore,
    dedupe: !opts["keep-duplicates"],
  });

  if (opts.out) {
    const rows = opts.all ? [...result.leads, ...result.excluded] : result.leads;
    const outPath = resolve(opts.dir && !opts.out.startsWith("/") ? join(opts.dir, opts.out) : opts.out);
    const fmt = writeTable(outPath, rows);
    if (opts.json) json({ ...result.summary, out: outPath, format: fmt, written: rows.length });
    else {
      printScoreSummary(result.summary);
      out(`Wrote ${rows.length} leads to ${opts.out}`);
    }
    return 0;
  }
  if (opts.json) {
    json(opts.all ? result : { summary: result.summary, leads: result.leads });
    return 0;
  }
  printScoreSummary(result.summary);
  if (result.leads.length) {
    out("\nQualified leads:");
    for (const l of result.leads) out(`  ${String(l.icp_score).padStart(3)}  ${truncate(leadLabel(l), 40).padEnd(40)}  ${truncate(l.title, 30)}`);
  }
  if (opts.all && result.excluded.length) {
    out("\nNot qualified:");
    for (const l of result.excluded) {
      out(`  ${String(l.icp_score).padStart(3)}  ${truncate(leadLabel(l), 40).padEnd(40)}  ${l.icp_status}: ${truncate(l.icp_reasons.split(" | ")[0].replace(/^excluded: /, ""), 70)}`);
    }
  }
  if (!opts.all && (result.excluded.length || result.duplicates.length)) {
    out("\nUse --all to see excluded and below-minimum leads, or --out <file> to save results.");
  }
  return 0;
}

function runLint(argv) {
  const opts = parseLocalArgs(argv, {
    channel: "string",
    suppression: "string",
    "no-suppression": "boolean",
    dir: "string",
    json: "boolean",
  });
  if (opts.help) {
    out(LINT_HELP);
    return 0;
  }
  const file = opts._[0];
  if (!file) throw new LocalCliError("lint requires a drafts file, e.g. traxy local lint drafts.json");
  const records = readTable(resolveInput(opts, file));
  const result = lintDrafts(records, { channel: opts.channel, suppression: resolveSuppression(opts) });
  if (opts.json) json(result);
  else {
    const s = result.summary;
    out(`Checked ${s.drafts} drafts: ${s.pass} pass, ${s.warn} with warnings, ${s.fail} failed`);
    for (const r of result.results) {
      out(`  row ${r.row} [${r.channel}, ${r.chars} chars] ${r.status}`);
      for (const i of r.issues) out(`      ${i.severity}: ${i.rule}: ${i.message}`);
    }
  }
  return result.summary.fail > 0 ? 1 : 0;
}

function queuePath(opts) {
  return defaultPath(opts, opts.queue, LOCAL_FILES.queue);
}

function parseIds(list) {
  const ids = [];
  for (const part of list) {
    for (const p of String(part).split(",")) {
      const t = p.trim();
      if (!t) continue;
      if (!/^\d+$/.test(t)) throw new LocalCliError(`invalid queue id "${t}"`);
      ids.push(Number(t));
    }
  }
  return ids;
}

function printItems(items) {
  if (!items.length) {
    out("(no items)");
    return;
  }
  for (const it of items) {
    out(
      `  #${it.id} [${it.status}]${it.channel ? ` ${it.channel}` : ""} ${truncate(leadLabel(it.lead || {}), 40)}` +
        `${it.draft ? ` | ${truncate(it.draft, 60)}` : ""}`
    );
  }
}

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}

async function interactiveReview(queue) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((res) => rl.question(q, res));
  try {
    const pending = queue.list("pending");
    if (!pending.length) {
      out("No pending items in the queue.");
      return;
    }
    out(`${pending.length} pending items. [a]pprove, [r]eject, [e]dit draft, [s]kip, [q]uit`);
    for (const item of pending) {
      let done = false;
      while (!done) {
        out(`\n#${item.id}${item.channel ? ` (${item.channel})` : ""} ${leadLabel(item.lead || {})}`);
        if (item.subject) out(`Subject: ${item.subject}`);
        out(item.draft ? item.draft : "(no draft)");
        const ans = (await ask("Decision [a/r/e/s/q]: ")).trim().toLowerCase();
        if (ans === "a") {
          queue.setStatus([item.id], "approved");
          done = true;
        } else if (ans === "r") {
          queue.setStatus([item.id], "rejected");
          done = true;
        } else if (ans === "e") {
          const text = await ask("New draft: ");
          queue.edit(item.id, { draft: text });
        } else if (ans === "s" || ans === "") {
          done = true;
        } else if (ans === "q") {
          queue.save();
          out("Stopped. Decisions so far are saved.");
          return;
        }
      }
    }
    queue.save();
    out(`\nDone. ${JSON.stringify(queue.counts())}`);
  } finally {
    rl.close();
  }
}

async function runQueue(argv, { reviewAlias = false } = {}) {
  const opts = parseLocalArgs(argv, {
    queue: "string",
    dir: "string",
    status: "string",
    out: "string",
    format: "string",
    draft: "string",
    subject: "string",
    channel: "string",
    note: "string",
    set: "multi",
    stdin: "boolean",
    "all-pending": "boolean",
    json: "boolean",
  });
  if (opts.help) {
    out(QUEUE_HELP);
    return 0;
  }
  const actions = ["add", "list", "approve", "reject", "reopen", "edit", "export", "review"];
  let action = opts._[0];
  const args = opts._.slice(1);
  if (action && !actions.includes(action)) throw new LocalCliError(`unknown queue action "${action}". Run "traxy local queue --help"`);
  if (!action) {
    if (reviewAlias && process.stdin.isTTY && process.stdout.isTTY && !opts.json) action = "review";
    else {
      action = "list";
      if (reviewAlias && !opts.status) opts.status = "pending";
    }
  }

  const path = queuePath(opts);
  const queue = new LocalQueue(path).load();

  if (action === "add") {
    let rows;
    if (opts.stdin) {
      const text = (await readStdin()).trim();
      let data;
      try {
        data = text ? JSON.parse(text) : [];
      } catch (err) {
        throw new LocalCliError(`invalid JSON on stdin: ${err.message}`);
      }
      rows = Array.isArray(data) ? data : Array.isArray(data.leads) ? data.leads : Array.isArray(data.drafts) ? data.drafts : null;
      if (!rows) throw new LocalCliError("stdin must be a JSON array of rows");
    } else {
      if (!args[0]) throw new LocalCliError("queue add requires a file, e.g. traxy local queue add leads.csv");
      rows = readTable(resolveInput(opts, args[0]));
    }
    const added = queue.addRows(rows, { channel: opts.channel });
    queue.save();
    if (opts.json) json({ added: added.map((a) => a.id), counts: queue.counts(), queue: path });
    else out(`Added ${added.length} items to ${path} (${queue.counts().pending} pending)`);
    return 0;
  }

  if (action === "list") {
    const items = queue.list(opts.status || "all");
    if (opts.json) json({ counts: queue.counts(), items });
    else {
      const c = queue.counts();
      out(`Queue ${path}: ${c.total} items, ${c.pending} pending, ${c.approved} approved, ${c.rejected} rejected`);
      printItems(items);
    }
    return 0;
  }

  if (action === "approve" || action === "reject" || action === "reopen") {
    let ids = parseIds(args);
    if (opts["all-pending"]) ids = queue.list("pending").map((it) => it.id);
    if (!ids.length) throw new LocalCliError(`${action} requires at least one queue id, or --all-pending`);
    const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "pending";
    const changed = queue.setStatus(ids, status, opts.note);
    queue.save();
    if (opts.json) json({ changed, counts: queue.counts() });
    else out(`${status}: ${changed.map((c) => "#" + c.id).join(", ")}`);
    return 0;
  }

  if (action === "edit") {
    if (!args[0]) throw new LocalCliError("queue edit requires a queue id");
    const changes = { draft: opts.draft, subject: opts.subject, channel: opts.channel, note: opts.note };
    for (const kv of opts.set || []) {
      const eq = kv.indexOf("=");
      if (eq === -1) throw new LocalCliError(`--set expects key=value, got "${kv}"`);
      changes[kv.slice(0, eq)] = kv.slice(eq + 1);
    }
    if (Object.values(changes).every((v) => v === undefined)) {
      throw new LocalCliError("edit needs at least one change: --draft, --subject, --channel, --note, or --set key=value");
    }
    const item = queue.edit(args[0], changes);
    queue.save();
    if (opts.json) json(item);
    else {
      out(`Edited #${item.id}`);
      printItems([item]);
    }
    return 0;
  }

  if (action === "export") {
    const status = opts.status || "approved";
    if (opts.format && !["csv", "json"].includes(opts.format)) throw new LocalCliError("--format must be csv or json");
    const ext = opts.format || (opts.out && opts.out.toLowerCase().endsWith(".json") ? "json" : "csv");
    const target = opts.out
      ? resolve(opts.dir && !opts.out.startsWith("/") ? join(opts.dir, opts.out) : opts.out)
      : join(workspaceDir(opts), (status === "all" ? "all" : status) + "." + ext);
    const res = queue.export(target, { status, format: opts.format });
    if (opts.json) json(res);
    else out(`Exported ${res.count} ${status === "all" ? "" : status + " "}items to ${res.path}`);
    return 0;
  }

  if (action === "review") {
    if (process.stdin.isTTY && process.stdout.isTTY) {
      await interactiveReview(queue);
    } else {
      const items = queue.list("pending");
      if (opts.json) json({ counts: queue.counts(), items });
      else {
        out(`Pending items (${items.length}). Interactive review needs a terminal; use "traxy local queue approve <id>" or "reject <id>".`);
        printItems(items);
      }
    }
    return 0;
  }
  return 0;
}

async function runPush(argv, env, makeClient) {
  const opts = parseLocalArgs(argv, {
    confirm: "boolean",
    "dry-run": "boolean",
    "list-name": "string",
    queue: "string",
    dir: "string",
    workspace: "string",
    token: "string",
    json: "boolean",
  });
  if (opts.help) {
    out(PUSH_HELP);
    return 0;
  }
  const path = queuePath(opts);
  const queue = new LocalQueue(path).load();
  const approved = queue.list("approved");
  const urls = [];
  const missing = [];
  for (const it of approved) {
    const u = (it.lead && (it.lead.linkedin_url || it.lead.linkedin)) || "";
    if (u) {
      if (!urls.includes(u)) urls.push(u);
    } else missing.push(it.id);
  }
  const dryRun = !opts.confirm || Boolean(opts["dry-run"]);
  const plan = {
    queue: path,
    approved: approved.length,
    linkedin_urls: urls,
    skipped_without_linkedin_url: missing,
    dry_run: dryRun,
    tool: "traxy_add_lead",
  };
  if (dryRun) {
    if (opts.json) json(plan);
    else {
      out(`Dry run: ${urls.length} approved leads with a LinkedIn URL would be added to traxy Cloud via traxy_add_lead.`);
      for (const u of urls) out(`  ${u}`);
      if (missing.length) out(`Skipped (no LinkedIn URL): ${missing.map((m) => "#" + m).join(", ")}`);
      out('Pass --confirm to push. This requires "traxy login".');
    }
    return 0;
  }
  if (!urls.length) {
    if (opts.json) json({ ...plan, pushed: 0, results: [] });
    else out("Nothing to push: no approved items with a LinkedIn URL.");
    return 0;
  }
  const client = makeClient(opts, env);
  const results = [];
  for (let i = 0; i < urls.length; i += 25) {
    const batch = urls.slice(i, i + 25);
    const params = { linkedinUrls: batch };
    if (opts["list-name"]) params.listName = opts["list-name"];
    if (opts.workspace) params.workspaceId = opts.workspace;
    results.push(await client.addLead(params));
  }
  const stamp = new Date().toISOString();
  for (const it of approved) {
    const u = (it.lead && (it.lead.linkedin_url || it.lead.linkedin)) || "";
    if (u) it.pushed_at = stamp;
  }
  queue.save();
  if (opts.json) json({ ...plan, pushed: urls.length, results });
  else {
    out(`Pushed ${urls.length} approved leads to traxy Cloud.`);
    json(results);
  }
  return 0;
}

/** Runs "traxy init" or "traxy local ...". Returns an exit code. */
export async function runLocalCli(command, argv, env = process.env, makeClient) {
  try {
    if (command === "init") return runInit(argv);
    const sub = argv[0];
    const rest = argv.slice(1);
    if (!sub || sub === "--help" || sub === "-h" || sub === "help") {
      out(LOCAL_HELP);
      return 0;
    }
    if (sub === "score") return runScore(rest);
    if (sub === "lint") return runLint(rest);
    if (sub === "queue") return await runQueue(rest);
    if (sub === "review") {
      if (rest[0] === "--help" || rest[0] === "-h") {
        out(QUEUE_HELP);
        return 0;
      }
      return await runQueue(rest, { reviewAlias: true });
    }
    if (sub === "push") return await runPush(rest, env, makeClient);
    throw new LocalCliError(`unknown local command "${sub}". Run "traxy local --help"`);
  } catch (err) {
    process.stderr.write(`traxy: ${err && err.message ? err.message : String(err)}\n`);
    return err instanceof LocalCliError || err instanceof SyntaxError ? 2 : 1;
  }
}
