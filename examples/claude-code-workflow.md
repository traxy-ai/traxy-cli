# traxy local outbound workflow for Claude Code, Cursor, and Codex

This recipe runs end to end on local sample data. No traxy account is needed.

## 1. Create a local workspace

```bash
npx traxy-ai init --dir outbound
cd outbound
```

This creates `icp.yaml`, `leads.csv`, `drafts.json`, `queue.json`, and `suppression.txt`.

## 2. Describe your ICP and score the leads you already have

Edit `icp.yaml` with your own title keywords, company size range, industries, locations, and exclusions. Then:

```bash
npx traxy-ai local score leads.csv --out scored.csv --json
```

Scoring is deterministic and every lead lists its reasons in `icp_reasons`.

## 3. Draft messages with your own model

Ask your coding agent to write one draft per qualified lead, using your own instructions and tone. Save them as `drafts.json` with `channel`, `first_name`, `company`, and `draft` fields.

## 4. Lint the drafts

```bash
npx traxy-ai local lint drafts.json
```

Fix any errors (unresolved `{{variables}}`, connection notes over 300 characters, suppressed recipients) and review warnings.

## 5. Queue and review

```bash
npx traxy-ai local queue add drafts.json
npx traxy-ai local review
npx traxy-ai local queue export --out approved.csv
```

Agents and CI can approve without a terminal: `npx traxy-ai local queue approve 1 2`.

## 6. Optional: move approved leads into traxy Cloud

Local mode works only on files you already have and never sends anything. When you need fresh ICP leads, creator and intent signals, AI message generation, or managed LinkedIn and email sending:

```bash
npx traxy-ai login
npx traxy-ai local push            # dry run, shows what would be added
npx traxy-ai local push --confirm  # adds approved leads to traxy by LinkedIn URL
```
