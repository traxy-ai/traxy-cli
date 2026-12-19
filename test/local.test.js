import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  LocalQueue,
  lintDrafts,
  loadIcp,
  loadSuppression,
  normalizeEmail,
  normalizeLinkedinUrl,
  parseCsv,
  parseIcp,
  parseSize,
  parseSuppression,
  parseYaml,
  readTable,
  scaffoldWorkspace,
  scoreLeads,
  toCsv,
} from "../src/index.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const binPath = join(root, "bin", "traxy.js");

function tmp() {
  return mkdtempSync(join(tmpdir(), "traxy-test-"));
}

function cli(args, opts = {}) {
  const res = spawnSync(process.execPath, [binPath, ...args], { encoding: "utf8", input: opts.input, cwd: opts.cwd });
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

function workspace() {
  const dir = tmp();
  scaffoldWorkspace(dir);
  return dir;
}

// ---------- parsing helpers ----------

test("CSV parser handles quotes, commas, escaped quotes, and CRLF", () => {
  const { headers, records } = parseCsv('name,note\r\n"Stone, Ava","said ""hi"""\r\nBob,plain\r\n');
  assert.deepEqual(headers, ["name", "note"]);
  assert.equal(records.length, 2);
  assert.equal(records[0].name, "Stone, Ava");
  assert.equal(records[0].note, 'said "hi"');
  assert.equal(records[1].note, "plain");
});

test("CSV writer round-trips values with commas and quotes", () => {
  const rows = [{ a: "x,y", b: 'q"z', c: "line\nbreak" }];
  const text = toCsv(rows);
  assert.deepEqual(parseCsv(text).records, rows);
});

test("YAML subset parses nested maps, lists, inline lists, comments, and scalars", () => {
  const doc = parseYaml(`
name: demo # trailing comment
titles:
  include:
    - founder
    - "vp sales"
  exclude: [intern, student]
company_size: { min: 11, max: 500 }
flag: true
empty:
items:
  - name: a
    n: 2
`);
  assert.equal(doc.name, "demo");
  assert.deepEqual(doc.titles.include, ["founder", "vp sales"]);
  assert.deepEqual(doc.titles.exclude, ["intern", "student"]);
  assert.deepEqual(doc.company_size, { min: 11, max: 500 });
  assert.equal(doc.flag, true);
  assert.equal(doc.empty, null);
  assert.deepEqual(doc.items, [{ name: "a", n: 2 }]);
});

test("YAML parser reports bad indentation and tabs", () => {
  assert.throws(() => parseYaml("a:\n  b: 1\n c: 2\n"), /YAML line/);
  assert.throws(() => parseYaml("a:\n\tb: 1\n"), /tabs/);
});

test("parseIcp accepts YAML, JSON, and objects and normalizes aliases", () => {
  const y = parseIcp("titles: [CEO]\ngeos:\n  include: [Canada]\n");
  assert.deepEqual(y.titles.include, ["CEO"]);
  assert.deepEqual(y.locations.include, ["Canada"]);
  const j = parseIcp('{"title": {"include": ["cto"]}, "companySize": "11-50", "minScore": 40}');
  assert.deepEqual(j.titles.include, ["cto"]);
  assert.deepEqual(j.company_size, { min: 11, max: 50 });
  assert.equal(j.min_score, 40);
  assert.throws(() => parseIcp("[1,2]"), /mapping/);
});

test("normalizers clean LinkedIn URLs, emails, and company sizes", () => {
  assert.equal(normalizeLinkedinUrl("http://linkedin.com/in/Ava-Stone-Example/"), "https://www.linkedin.com/in/ava-stone-example");
  assert.equal(normalizeLinkedinUrl("https://uk.linkedin.com/in/mia-chen-example?trk=x"), "https://www.linkedin.com/in/mia-chen-example");
  assert.equal(normalizeLinkedinUrl("linkedin.com/in/liam-park-example"), "https://www.linkedin.com/in/liam-park-example");
  assert.equal(normalizeLinkedinUrl(""), "");
  assert.equal(normalizeEmail("  Ava.Stone@Northwind.Example "), "ava.stone@northwind.example");
  assert.deepEqual(parseSize("1,001-5,000"), { min: 1001, max: 5000 });
  assert.deepEqual(parseSize("500+"), { min: 500, max: Infinity });
  assert.deepEqual(parseSize("42"), { min: 42, max: 42 });
  assert.equal(parseSize("unknown"), null);
});

// ---------- scoring ----------

test("scoreLeads on the sample workspace qualifies, excludes, and dedupes with reasons", () => {
  const dir = workspace();
  const icp = loadIcp(join(dir, "icp.yaml"));
  const suppression = loadSuppression(join(dir, "suppression.txt"));
  const res = scoreLeads(readTable(join(dir, "leads.csv")), { icp, suppression });
  assert.deepEqual(res.summary, { input: 9, qualified: 4, excluded: 3, below_min: 1, duplicates_removed: 1, min_score: 60 });
  assert.deepEqual(res.leads.map((l) => l.first_name), ["Ava", "Liam", "Mia", "Olivia"]);
  assert.equal(res.leads[0].email, "ava.stone@northwind.example");
  assert.equal(res.leads[0].linkedin_url, "https://www.linkedin.com/in/ava-stone-example");
  assert.match(res.leads[0].icp_reasons, /title matches "founder"/);
  const reasons = Object.fromEntries(res.excluded.map((l) => [l.first_name, l.icp_reasons]));
  assert.match(reasons.Noah, /excluded keyword "intern"/);
  assert.match(reasons.Emma, /domain competitor.example is excluded/);
  assert.match(reasons.Ethan, /suppression list/);
  assert.equal(res.duplicates[0].duplicate_of_row, 1);
});

test("scoreLeads respects --min-score override, keep-duplicates, and JSON input", () => {
  const dir = workspace();
  const icp = loadIcp(join(dir, "icp.yaml"));
  const rows = readTable(join(dir, "leads.csv"));
  assert.equal(scoreLeads(rows, { icp, minScore: 0 }).leads.length, 6);
  assert.equal(scoreLeads(rows, { icp, minScore: 100 }).leads.length, 4);
  assert.equal(scoreLeads(rows, { icp, dedupe: false }).summary.duplicates_removed, 0);
  const jsonPath = join(dir, "leads.json");
  writeFileSync(jsonPath, JSON.stringify({ leads: rows }));
  assert.equal(readTable(jsonPath).length, 9);
});

test("scoreLeads matches keywords on word boundaries and handles alternate column names", () => {
  const icp = parseIcp("titles:\n  include: [cto]\n");
  const res = scoreLeads(
    [
      { "Job Title": "CTO", "LinkedIn": "linkedin.com/in/a" },
      { "Job Title": "Director of Sales", "LinkedIn": "linkedin.com/in/b" },
    ],
    { icp }
  );
  const byTitle = Object.fromEntries([...res.leads, ...res.excluded].map((l) => [l["Job Title"], l.icp_score]));
  assert.ok(byTitle["CTO"] > byTitle["Director of Sales"]);
});

test("scoreLeads excludes companies by name and suppressed emails", () => {
  const icp = parseIcp("exclude_companies: [Globex]\n");
  const suppression = parseSuppression("# comment\nbad@example.com\n@blocked.example\n");
  const res = scoreLeads(
    [
      { first_name: "A", company: "Globex Media", email: "a@globex.example" },
      { first_name: "B", company: "Ok", email: "BAD@example.com" },
      { first_name: "C", company: "Ok", email: "c@blocked.example" },
      { first_name: "D", company: "Ok", email: "d@ok.example" },
    ],
    { icp, suppression }
  );
  assert.deepEqual(res.leads.map((l) => l.first_name), ["D"]);
  assert.equal(res.excluded.length, 3);
});

test("suppression matches LinkedIn profile URLs and slugs", () => {
  const suppression = parseSuppression("https://www.linkedin.com/in/Blocked-Person/\n");
  const res = scoreLeads([{ first_name: "X", linkedin_url: "linkedin.com/in/blocked-person" }], { icp: {}, suppression });
  assert.equal(res.summary.excluded, 1);
});

// ---------- lint ----------

test("lintDrafts flags length, placeholders, spam phrases, duplicates, suppression, and personalization", () => {
  const suppression = parseSuppression("optedout.example\n");
  const long = "Hi Ava, " + "x".repeat(300);
  const { results, summary } = lintDrafts(
    [
      { channel: "linkedin-note", first_name: "Ava", company: "Northwind", draft: "Hi Ava, glad to connect." },
      { channel: "linkedin-note", first_name: "Ava", company: "Northwind", draft: long },
      { channel: "linkedin-dm", first_name: "Liam", company: "Bluebird", draft: "Hi {{first_name}}, see [company]" },
      { channel: "email", first_name: "Mia", company: "Contoso", draft: "Hello there, act now for a guaranteed result" },
      { channel: "linkedin-dm", first_name: "Zed", company: "Zeta", draft: "Quick thought about pipeline for your sales team" },
      { channel: "linkedin-dm", first_name: "Yan", company: "Yotta", draft: "Quick thought about pipeline for your marketing team" },
      { channel: "email", first_name: "Ethan", email: "e@optedout.example", subject: "Hi", draft: "Hi Ethan, quick note" },
      { channel: "linkedin-dm", draft: "" },
    ],
    { suppression }
  );
  const rules = (i) => results[i].issues.map((x) => x.rule);
  assert.equal(results[0].status, "pass");
  assert.ok(rules(1).includes("too-long"));
  assert.ok(rules(2).includes("unresolved-variable"));
  assert.ok(rules(3).includes("spam-phrase"));
  assert.ok(rules(3).includes("missing-subject"));
  assert.ok(rules(3).includes("no-personalization"));
  assert.ok(rules(4).includes("duplicate-opener"));
  assert.ok(rules(5).includes("duplicate-opener"));
  assert.ok(rules(6).includes("suppressed"));
  assert.ok(rules(7).includes("empty"));
  assert.equal(summary.drafts, 8);
  assert.equal(summary.pass, 1);
});

test("lintDrafts uses the default channel and rejects unknown channels", () => {
  const res = lintDrafts([{ draft: "Hi Ava, " + "y".repeat(300) }], { channel: "linkedin-note" });
  assert.equal(res.results[0].channel, "linkedin-note");
  assert.equal(res.results[0].status, "fail");
  const dm = lintDrafts([{ draft: "Hi Ava, " + "y".repeat(300) }], { channel: "linkedin-dm" });
  assert.notEqual(dm.results[0].status, "fail");
  assert.throws(() => lintDrafts([], { channel: "fax" }), /unknown channel/);
});

test("lintDrafts detects identical drafts and reads CSV column aliases", () => {
  const res = lintDrafts([
    { first_name: "A", message: "Hi A, hello" },
    { first_name: "A", body: "Hi A, hello" },
  ]);
  assert.ok(res.results[0].issues.some((i) => i.rule === "duplicate-draft"));
});

// ---------- queue ----------

test("LocalQueue persists add, approve, reject, edit, reopen, and export", () => {
  const dir = tmp();
  const path = join(dir, "queue.json");
  const q = new LocalQueue(path).load();
  q.addRows([
    { first_name: "A", draft: "one" },
    { first_name: "B", message: "two", channel: "email", subject: "s" },
    { first_name: "C" },
  ]);
  q.save();
  const q2 = new LocalQueue(path).load();
  assert.equal(q2.items.length, 3);
  assert.equal(q2.get(2).draft, "two");
  assert.equal(q2.get(2).channel, "email");
  assert.equal(q2.get(2).subject, "s");
  q2.setStatus([1], "approved");
  q2.setStatus([2], "rejected", "not a fit");
  q2.edit(3, { draft: "three", company: "Co" });
  q2.setStatus([2], "pending");
  q2.save();
  const q3 = new LocalQueue(path).load();
  assert.deepEqual(q3.counts(), { total: 3, pending: 2, approved: 1, rejected: 0 });
  assert.equal(q3.get(3).draft, "three");
  assert.equal(q3.get(3).lead.company, "Co");
  assert.equal(q3.get(2).note, "not a fit");
  const out = q3.export(join(dir, "approved.csv"));
  assert.equal(out.count, 1);
  assert.match(readFileSync(out.path, "utf8"), /queue_id,status/);
  q3.add({ lead: { first_name: "D" } });
  assert.equal(q3.items[3].id, 4);
  assert.throws(() => q3.get(99), /not found/);
  assert.throws(() => q3.list("bogus"), /invalid status/);
});

test("scaffoldWorkspace does not overwrite existing files unless forced", () => {
  const dir = tmp();
  const first = scaffoldWorkspace(dir);
  assert.ok(first.created.includes("icp.yaml"));
  writeFileSync(join(dir, "icp.yaml"), "name: mine\n");
  const second = scaffoldWorkspace(dir);
  assert.ok(second.skipped.includes("icp.yaml"));
  assert.equal(readFileSync(join(dir, "icp.yaml"), "utf8"), "name: mine\n");
  scaffoldWorkspace(dir, { force: true });
  assert.match(readFileSync(join(dir, "icp.yaml"), "utf8"), /titles:/);
});

// ---------- CLI ----------

test("CLI init creates a workspace, respects --dir, and keeps existing files", () => {
  const dir = join(tmp(), "ws");
  const r = cli(["init", "--dir", dir, "--json"]);
  assert.equal(r.code, 0);
  const parsed = JSON.parse(r.stdout);
  for (const f of ["icp.yaml", "leads.csv", "queue.json", "suppression.txt", "drafts.json"]) {
    assert.ok(existsSync(join(dir, f)), f);
    assert.ok(parsed.created.includes(f));
  }
  const again = cli(["init", "--dir", dir]);
  assert.match(again.stdout, /Kept existing/);
  assert.equal(cli(["init", "--nope"]).code, 2);
});

test("CLI local score prints summary, supports --json, --all, --min-score, and --out", () => {
  const dir = workspace();
  const base = ["local", "score", "leads.csv", "--dir", dir];
  const plain = cli(base);
  assert.equal(plain.code, 0);
  assert.match(plain.stdout, /Scored 9 leads: 4 qualified, 3 excluded, 1 below minimum \(60\), 1 duplicates removed/);

  const j = JSON.parse(cli([...base, "--json"]).stdout);
  assert.equal(j.leads.length, 4);
  assert.equal(j.excluded, undefined);
  const all = JSON.parse(cli([...base, "--json", "--all"]).stdout);
  assert.equal(all.excluded.length, 4);
  assert.equal(all.duplicates.length, 1);

  const min = JSON.parse(cli([...base, "--json", "--min-score", "100"]).stdout);
  assert.equal(min.leads.length, 3);

  const outPath = join(dir, "scored.json");
  const o = cli([...base, "--out", outPath]);
  assert.equal(o.code, 0);
  assert.equal(JSON.parse(readFileSync(outPath, "utf8")).length, 4);
  const csvOut = join(dir, "scored.csv");
  cli([...base, "--out", csvOut, "--all"]);
  assert.equal(parseCsv(readFileSync(csvOut, "utf8")).records.length, 8);

  const shown = cli([...base, "--all"]);
  assert.doesNotMatch(shown.stdout, /excluded: excluded:/);
});

test("CLI local score reports missing files and bad options", () => {
  const dir = workspace();
  assert.equal(cli(["local", "score", "--dir", dir]).code, 2);
  assert.equal(cli(["local", "score", "missing.csv", "--dir", dir]).code, 1);
  assert.equal(cli(["local", "score", "leads.csv", "--dir", dir, "--min-score", "abc"]).code, 2);
  assert.equal(cli(["local", "score", "leads.csv", "--dir", dir, "--unknown"]).code, 2);
  const empty = tmp();
  assert.match(cli(["local", "score", join(dir, "leads.csv"), "--dir", empty]).stderr, /no ICP file/);
});

test("CLI local lint returns exit code 1 on failures and supports --channel and --json", () => {
  const dir = workspace();
  const r = cli(["local", "lint", "drafts.json", "--dir", dir]);
  assert.equal(r.code, 1);
  assert.match(r.stdout, /Checked 4 drafts: 2 pass, 0 with warnings, 2 failed/);
  const j = JSON.parse(cli(["local", "lint", "drafts.json", "--dir", dir, "--json"]).stdout);
  assert.equal(j.summary.fail, 2);
  const noSup = JSON.parse(cli(["local", "lint", "drafts.json", "--dir", dir, "--json", "--no-suppression"]).stdout);
  assert.equal(noSup.summary.fail, 1);

  const ok = join(dir, "ok.json");
  writeFileSync(ok, JSON.stringify([{ first_name: "Ava", draft: "Hi Ava, " + "z".repeat(310) }]));
  assert.equal(JSON.parse(cli(["local", "lint", ok, "--dir", dir, "--json", "--channel", "linkedin-note"]).stdout).summary.fail, 1);
  assert.equal(cli(["local", "lint", ok, "--dir", dir, "--channel", "linkedin-dm"]).code, 0);
  assert.equal(cli(["local", "lint", ok, "--dir", dir, "--channel", "fax"]).code, 1);
});

test("CLI local queue add, list, approve, reject, edit, export, and review", () => {
  const dir = workspace();
  const d = ["--dir", dir];
  cli(["local", "score", "leads.csv", ...d, "--out", "scored.csv"]);
  const add = JSON.parse(cli(["local", "queue", "add", "scored.csv", ...d, "--json"]).stdout);
  assert.deepEqual(add.added, [1, 2, 3, 4]);

  assert.equal(cli(["local", "queue", "approve", "1,2", ...d]).code, 0);
  assert.equal(cli(["local", "queue", "reject", "3", "--note", "skip", ...d]).code, 0);
  assert.equal(cli(["local", "queue", "edit", "4", "--draft", "Hi Olivia", "--set", "title=Founder", ...d]).code, 0);

  const list = JSON.parse(cli(["local", "queue", "list", ...d, "--json"]).stdout);
  assert.deepEqual(list.counts, { total: 4, pending: 1, approved: 2, rejected: 1 });
  assert.equal(list.items[3].draft, "Hi Olivia");
  assert.equal(list.items[3].lead.title, "Founder");

  const pending = JSON.parse(cli(["local", "review", ...d, "--json"]).stdout);
  assert.equal(pending.items.length, 1);

  const exp = cli(["local", "queue", "export", ...d, "--out", "approved.csv"]);
  assert.equal(exp.code, 0);
  assert.equal(parseCsv(readFileSync(join(dir, "approved.csv"), "utf8")).records.length, 2);
  cli(["local", "queue", "export", ...d, "--status", "all", "--format", "json"]);
  assert.equal(JSON.parse(readFileSync(join(dir, "queue.json"), "utf8")).items.length, 4);
  assert.equal(JSON.parse(readFileSync(join(dir, "all.json"), "utf8")).length, 4);

  assert.equal(cli(["local", "queue", "reopen", "3", ...d]).code, 0);
  assert.equal(cli(["local", "queue", "approve", "abc", ...d]).code, 2);
  assert.equal(cli(["local", "queue", "approve", "99", ...d]).code, 1);
  assert.equal(cli(["local", "queue", "dance", ...d]).code, 2);
  assert.equal(cli(["local", "queue", "edit", "1", ...d]).code, 2);
});

test("CLI local queue add --stdin accepts JSON rows", () => {
  const dir = workspace();
  const r = cli(["local", "queue", "add", "--stdin", "--dir", dir, "--json"], {
    input: JSON.stringify([{ first_name: "A", draft: "Hi A" }, { first_name: "B" }]),
  });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.stdout).added, [1, 2]);
});

test("CLI local push is a dry run by default and lists approved LinkedIn URLs", () => {
  const dir = workspace();
  const d = ["--dir", dir];
  cli(["local", "score", "leads.csv", ...d, "--out", "scored.csv"]);
  cli(["local", "queue", "add", "scored.csv", ...d]);
  cli(["local", "queue", "approve", "1", "2", ...d]);
  const r = cli(["local", "push", ...d, "--json"]);
  assert.equal(r.code, 0);
  const plan = JSON.parse(r.stdout);
  assert.equal(plan.dry_run, true);
  assert.equal(plan.linkedin_urls.length, 2);
  assert.equal(plan.tool, "traxy_add_lead");
  const forced = JSON.parse(cli(["local", "push", ...d, "--json", "--confirm", "--dry-run"]).stdout);
  assert.equal(forced.dry_run, true);
});

test("CLI help documents local mode and keeps version and endpoint correct", () => {
  const help = cli(["--help"]).stdout;
  assert.match(help, /traxy v1\.2\.0/);
  assert.match(help, /local score/);
  assert.match(cli(["local", "--help"]).stdout, /traxy local <command>/);
  assert.match(cli(["init", "--help"]).stdout, /traxy init/);
  assert.equal(cli(["--version"]).stdout.trim(), "1.2.0");
  assert.equal(cli(["local", "bogus"]).code, 2);
});

test("local mode sources contain no em dashes, bad MCP host, or pricing", () => {
  const files = ["src/local.js", "src/local-cli.js", "README.md", "examples/local-outbound-pipeline.mjs", "examples/openai-agents-sdk.mjs", "examples/claude-code-workflow.md"];
  for (const f of files) {
    const text = readFileSync(join(root, f), "utf8");
    assert.doesNotMatch(text, /\u2014/, f);
    assert.doesNotMatch(text, /mcp\.traxy\.ai/, f);
    assert.doesNotMatch(text, /\$\d/, f);
  }
});

test("examples run end to end offline", () => {
  for (const f of ["examples/local-outbound-pipeline.mjs", "examples/openai-agents-sdk.mjs"]) {
    const res = spawnSync(process.execPath, [join(root, f)], { encoding: "utf8" });
    assert.equal(res.status, 0, f + ": " + res.stderr);
  }
});
