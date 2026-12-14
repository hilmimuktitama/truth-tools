// Loads src/checks/extensions/*.js. Extension code never runs in this process:
// manifests are read in a permission-restricted child process and arrive as
// plain JSON. Text is cleaned and params schemas are checked against a small
// allowed subset before anything can compile them. This file
// imports only Node built-ins plus sandbox.js, so the config compiler can know
// every extension id and params schema without a dependency cycle.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { SPIKE_ROOT, insideSandbox, runIsolated } from './sandbox.js';
import { checkParamsSchema } from './schema-subset.js';
import { CAPS, clean, sanitizeManifest } from './text.js';

export const EXTENSIONS_DIR = join(SPIKE_ROOT, 'src', 'checks', 'extensions');

/** Build a registry entry for one extension file (path relative to the spike root, or absolute). */
export function loadExtension(file, { timeoutMs } = {}) {
  const id = file.replace(/^.*[\\/]/, '').replace(/\.js$/, '');
  const entry = { id, file, added_by: 'extension', isolated: true, manifest: null, manifestIssues: [], run: null, loadError: null };
  const result = runIsolated({ mode: 'manifest', file }, { timeoutMs });
  try {
    if (!result.ok) throw new Error(result.error);
    if (!result.manifest || typeof result.manifest !== 'object') throw new Error('module does not export a manifest');
    if (!result.hasRun) throw new Error('module does not export run(context)');
    const { manifest, changed } = sanitizeManifest(JSON.parse(JSON.stringify(result.manifest)));
    entry.manifestIssues = changed.map(key => `manifest.${key} is too long or contains control characters`);
    if (manifest.params !== null && manifest.params !== undefined) {
      const problem = checkParamsSchema(manifest.params);
      if (problem) throw new Error(`manifest.params is not allowed: ${problem}`);
    }
    for (const key of ['title', 'question', 'how_it_decides', 'emits', 'config_key', 'added_by']) {
      if (typeof manifest[key] !== 'string') throw new Error(`manifest.${key} must be text`);
    }
    for (const key of ['reads', 'tests']) {
      if (!Array.isArray(manifest[key]) || !manifest[key].every(v => typeof v === 'string')) throw new Error(`manifest.${key} must be a list of text`);
    }
    if (manifest.id !== id) throw new Error(`manifest.id ${JSON.stringify(manifest.id)} must equal the file name ${id}`);
    entry.manifest = manifest;
  } catch (error) {
    entry.loadError = clean(error.message, CAPS.error);
  }
  return entry;
}

export const extensionChecks = insideSandbox ? [] : readdirSync(EXTENSIONS_DIR)
  .filter(name => /^[a-z][a-z0-9_]*\.js$/.test(name)).sort()
  .map(name => loadExtension(`src/checks/extensions/${name}`));

export const extensionById = new Map(extensionChecks.map(entry => [entry.id, entry]));
