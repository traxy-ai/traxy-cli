#!/usr/bin/env node
// Local outbound pipeline: scaffold, score, queue, approve, export.
// Runs fully offline on sample data. No traxy account needed.
//
//   node examples/local-outbound-pipeline.mjs [workspace-dir]
//
// From your own code, import the same helpers:
//   import { parseIcp, scoreLeads, lintDrafts, LocalQueue } from "traxy-ai";

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalQueue, lintDrafts, loadIcp, loadSuppression, readTable, scaffoldWorkspace, scoreLeads } from "../src/index.js";

const dir = process.argv[2] || mkdtempSync(join(tmpdir(), "traxy-local-"));

// 1. Create a local workspace with icp.yaml, sample leads, drafts, and a suppression list.
const scaffold = scaffoldWorkspace(dir);
console.log("workspace:", scaffold.dir);

// 2. Score the leads you already have against your own ICP rules.
const icp = loadIcp(join(dir, "icp.yaml"));
const suppression = loadSuppression(join(dir, "suppression.txt"));
const scored = scoreLeads(readTable(join(dir, "leads.csv")), { icp, suppression });
console.log("score summary:", scored.summary);
for (const lead of scored.leads) {
  console.log("  " + lead.icp_score + "  " + lead.first_name + " " + lead.last_name + ", " + lead.company);
}

// 3. Lint drafts that you or your own agent wrote.
const lint = lintDrafts(readTable(join(dir, "drafts.json")), { suppression });
console.log("lint summary:", lint.summary);

// 4. Put qualified leads into the local approval queue, then approve or reject.
const queue = new LocalQueue(join(dir, "queue.json")).load();
queue.addRows(scored.leads);
for (const item of queue.list("pending")) {
  // Replace this rule with a human decision ("traxy local review") or your own agent's judgment.
  queue.setStatus([item.id], Number(item.lead.icp_score) >= 80 ? "approved" : "rejected");
}
queue.save();
console.log("queue:", queue.counts());

// 5. Export approved leads to a clean file.
const exported = queue.export(join(dir, "approved.csv"));
console.log("exported:", exported);
console.log(readFileSync(exported.path, "utf8").split("\n").slice(0, 2).join("\n"));

console.log("Next: run 'traxy login' and 'traxy local push --confirm' to add approved leads to traxy Cloud.");
