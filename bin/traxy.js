#!/usr/bin/env node
import { runCli } from "../src/cli.js";

runCli(process.argv.slice(2)).then((code) => {
  if (typeof code === "number" && code !== 0) process.exitCode = code;
}).catch((err) => {
  const msg = err && err.message ? err.message : String(err);
  process.stderr.write(`traxy: ${msg}\n`);
  process.exitCode = 1;
});
