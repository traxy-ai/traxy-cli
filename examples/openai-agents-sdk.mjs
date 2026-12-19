#!/usr/bin/env node
// Pattern for agents (OpenAI Agents SDK, Claude Code, Cursor, or any tool-calling runtime):
// expose traxy local mode as plain functions the agent can call on local files.
// No traxy account is needed for these local tools. Drafting is done by YOUR model,
// using YOUR prompts; traxy local mode only checks structure.
//
//   node examples/openai-agents-sdk.mjs
//
// With the OpenAI Agents SDK you would wrap each function below in a tool, for example:
//   import { tool } from "@openai/agents";
//   const scoreTool = tool({ name: "score_local_leads", description: "...", parameters: ..., execute: localTools.scoreLocalLeads });

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalQueue, lintDrafts, loadIcp, loadSuppression, readTable, scaffoldWorkspace, scoreLeads, writeTable } from "../src/index.js";

const dir = mkdtempSync(join(tmpdir(), "traxy-agent-"));
scaffoldWorkspace(dir);

export const localTools = {
  scoreLocalLeads({ leadsFile = "leads.csv", minScore } = {}) {
    return scoreLeads(readTable(join(dir, leadsFile)), {
      icp: loadIcp(join(dir, "icp.yaml")),
      suppression: loadSuppression(join(dir, "suppression.txt")),
      minScore,
    });
  },
  lintLocalDrafts({ drafts }) {
    const path = join(dir, "agent-drafts.json");
    writeTable(path, drafts, "json");
    return lintDrafts(readTable(path), { suppression: loadSuppression(join(dir, "suppression.txt")) });
  },
  queueForReview({ leads }) {
    const queue = new LocalQueue(join(dir, "queue.json")).load();
    const added = queue.addRows(leads);
    queue.save();
    return { added: added.map((a) => a.id), counts: queue.counts() };
  },
};

// A tiny simulated agent loop using only local tools.
const scored = localTools.scoreLocalLeads();
console.log("agent: scored", scored.summary);

// The agent (your model) writes drafts. These stand in for that step.
const drafts = scored.leads.map((lead) => ({
  channel: "linkedin-note",
  first_name: lead.first_name,
  company: lead.company,
  linkedin_url: lead.linkedin_url,
  email: lead.email,
  draft: "Hi " + lead.first_name + ", came across " + lead.company + " and would be glad to connect.",
}));

const lint = localTools.lintLocalDrafts({ drafts });
console.log("agent: lint", lint.summary);

const clean = drafts.filter((_, i) => lint.results[i].status !== "fail").map((d, i) => ({ ...scored.leads[i], ...d }));
console.log("agent: queued", localTools.queueForReview({ leads: clean }));
console.log("A human approves with 'traxy local review'. Sending happens only through traxy Cloud after 'traxy login'.");
