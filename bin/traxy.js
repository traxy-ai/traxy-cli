#!/usr/bin/env node
import { runCli } from "../src/cli.js";

runCli(process.argv.slice(2)).catch((err) => {
  const msg = err && err.message ? err.message : String(err);
  process.stderr.write(`traxy: ${msg}\n`);
  process.exit(1);
});
