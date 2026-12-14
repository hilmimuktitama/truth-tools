#!/usr/bin/env node
import { main } from '../src/agent/cli.js';

const { code, out, json } = await main(process.argv.slice(2));
// With --json, machine output always goes to stdout. Plain text errors go to stderr.
(code === 0 || json ? process.stdout : process.stderr).write(out);
process.exitCode = code;
