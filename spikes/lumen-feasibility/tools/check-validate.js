// npm run check:validate
// Validates every finder in the registry against the contract in docs/design/check-registry.md.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import Ajv2020 from 'ajv/dist/2020.js';

import { checkCertificate, loadCheckerData } from '../src/checker.js';
import { KNOWN_EMITS, registry } from '../src/checks/index.js';
import { executeCheck } from '../src/checks/execute.js';
import { READ_SOURCES } from '../src/checks/pipeline.js';
import { normalizeSignals, verifyFinding } from '../src/checks/verify.js';
import { extensionParams } from '../src/config.js';
import { checkParamsSchema } from '../src/checks/schema-subset.js';
import { MANIFEST_TEXT_CAPS, sanitizeManifest } from '../src/checks/text.js';
import { scenarios } from './scenarios.js';
import { ROOT } from './check-new.js';

const MANIFEST_STRINGS = ['id', 'title', 'question', 'how_it_decides', 'emits', 'config_key', 'added_by'];

/** Shorten one duration step of a certificate by a day, keeping the totals as claimed. */
export function tamper(certificate) {
  const copy = structuredClone(certificate);
  const step = copy.steps.find(s => s.kind === 'duration' && s.days > 0);
  if (!step) return null;
  step.days -= 1;
  return copy;
}

export function validateEntry(entry, { dataset, raw, root = ROOT }) {
  const problems = [];
  const bad = message => problems.push(message);
  if (entry.loadError) return [`module failed to load: ${entry.loadError}`];
  const { manifest } = entry;
  for (const key of MANIFEST_STRINGS) {
    if (typeof manifest[key] !== 'string' || !manifest[key].trim()) bad(`manifest.${key} must be a non-empty string`);
  }
  if (!/^[a-z][a-z0-9_]*$/.test(manifest.id ?? '')) bad('manifest.id must be snake_case');
  for (const key of sanitizeManifest(manifest).changed) bad(`manifest.${key} is too long or contains control characters (limits: ${JSON.stringify(MANIFEST_TEXT_CAPS)}, reads and tests: 10 entries of 120 characters)`);
  for (const issue of entry.manifestIssues ?? []) bad(issue);
  if (!Array.isArray(manifest.reads) || !manifest.reads.length) bad('manifest.reads must list what the check reads');
  else for (const read of manifest.reads) if (!(read in READ_SOURCES)) bad(`manifest.reads has unknown source ${JSON.stringify(read)} (known: ${Object.keys(READ_SOURCES).join(', ')})`);
  if (!KNOWN_EMITS.includes(manifest.emits)) bad(`manifest.emits ${JSON.stringify(manifest.emits)} is not a known certificate kind or "signal" (${KNOWN_EMITS.join(', ')})`);
  if (manifest.added_by !== entry.added_by) bad(`manifest.added_by must be ${JSON.stringify(entry.added_by)} for a file in this location`);
  if (entry.added_by === 'extension' && manifest.config_key !== `checks.extensions.${manifest.id}`) bad(`manifest.config_key must be checks.extensions.${manifest.id}`);
  if (manifest.params !== null) {
    // Check the allowed subset first: a hostile schema must never reach Ajv.
    const problem = checkParamsSchema(manifest.params);
    if (problem) bad(`manifest.params is not allowed: ${problem}`);
    else {
      try {
        new Ajv2020({ useDefaults: true }).compile(manifest.params);
        extensionParams(manifest.id, manifest, {});
      } catch (error) {
        bad(`manifest.params is not a usable JSON Schema with defaults: ${error.message}`);
      }
    }
  }
  if (!Array.isArray(manifest.tests) || !manifest.tests.length) bad('manifest.tests must list at least one test file');
  else for (const test of manifest.tests) if (!existsSync(join(root, test))) bad(`listed test ${test} does not exist`);
  if (entry.added_by === 'extension' && existsSync(resolve(root, entry.file))) {
    const source = readFileSync(resolve(root, entry.file), 'utf8');
    // Best-effort lint, not a sandbox: the permission-restricted process is the real limit.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1');
    if (/\b(import|require|getBuiltinModule|binding|dlopen|eval)\b|\bnew\s+Function\b|\bFunction\s*\(/.test(code)) bad('extension files must not import anything or use eval; use the context object');
  }
  if (problems.length) return problems;

  let output;
  const params = extensionParams(manifest.id, manifest, {});
  const result = executeCheck(entry, dataset, params);
  if (!result.ok) return [`run(context) failed: ${result.error}`];
  output = result.output;
  if (!output || typeof output !== 'object') return ['run(context) must return an object'];
  try {
    normalizeSignals(entry, output.signals ?? []);
  } catch (error) {
    bad(error.message);
  }
  const findings = output.findings ?? [];
  if (!Array.isArray(findings)) return [...problems, 'findings must be an array'];
  if (manifest.emits === 'signal' && findings.length) bad('a signal check may not return findings');
  const ids = findings.map(f => f?.id);
  if (new Set(ids).size !== ids.length) bad('a finder returned two findings for the same claim id');
  if (manifest.emits !== 'signal') {
    findings.forEach((finding, i) => {
      const verified = verifyFinding(dataset, raw, entry, finding, i);
      if (verified.status === 'check_failed') bad(`finding ${verified.id} was rejected: ${verified.checker.errors.join('; ')}`);
      if (!finding?.certificate) return;
      const forged = tamper(finding.certificate);
      if (!forged) return;
      if (checkCertificate(forged, 'min', { data: raw }).ok) bad(`a tampered copy of the certificate for ${finding.id} was accepted by the checker`);
    });
  }
  return problems;
}

/** Static manifest checks run once. The run checks repeat on every scenario dataset. */
export function validateAll({ root = ROOT, entries = registry, scenarioList = scenarios() } = {}) {
  try {
    return entries.map(entry => {
      const problems = [];
      scenarioList.forEach(({ name, dataset }, i) => {
        const raw = loadCheckerData({ dataDir: dataset.dataDir, configPath: dataset.configPath });
        const found = validateEntry(entry, { dataset, raw, root });
        // Manifest problems do not depend on the dataset, so report them once.
        for (const p of i === 0 ? found : found.filter(p => /run\(context\)|finding|signal|tampered/.test(p))) {
          problems.push(i === 0 ? p : `[${name}] ${p}`);
        }
      });
      return { id: entry.id, file: entry.file, problems };
    });
  } finally {
    for (const { cleanup } of scenarioList) cleanup();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = validateAll();
  for (const { id, file, problems } of results) {
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${id} (${file})`);
    for (const problem of problems) console.log(`       - ${problem}`);
  }
  const failed = results.filter(r => r.problems.length).length;
  console.log(failed ? `${failed} of ${results.length} checks failed validation` : `all ${results.length} checks valid`);
  process.exit(failed ? 1 : 0);
}
