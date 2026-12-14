// npm run check:new -- <id> [--signal]
// Scaffolds src/checks/extensions/<id>.js and test/extensions/<id>.test.js.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const titleOf = id => id.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());

function extensionSource(id, signal) {
  const emits = signal ? 'signal' : 'lower_bound_chain';
  const body = signal ? `export function run(context) {
  // Read only from \`context\` (items, claims, today, params, exportFile, helpers).
  // Return advisory signals. Each signal needs: id, severity ('info' | 'warn'),
  // subject, headline and at least one evidence entry { source, locator, field, value }.
  const signals = [];
  return { signals };
}
` : `export function run(context) {
  // Return findings built by context.helpers.evaluate(claim) for claims from context.commitments.
  // The registry sends every certificate to the independent checker. Do not call the checker.
  const findings = [];
  return { findings };
}
`;
  return `// Extension files import nothing: everything a check may use arrives in \`context\`.
export const manifest = {
  id: '${id}',
  title: '${titleOf(id)}',
  question: 'TODO: the question this check answers, in plain English?',
  how_it_decides: 'TODO: how the check decides, in one or two plain sentences.',
  reads: ['tracker export (CSV)'], // known sources: 'tracker export (CSV)', 'status report claims', 'team rules'
  emits: '${emits}',
  config_key: 'checks.extensions.${id}',
  params: null, // or a JSON Schema for checks.extensions.${id}.params
  added_by: 'extension',
  tests: ['test/extensions/${id}.test.js'],
};

${body}`;
}

function testSource(id, signal) {
  return `import test from 'node:test';
import assert from 'node:assert/strict';

import { loadDataset } from '../../src/data.js';
import { makeContext } from '../../src/checks/context.js';
import { extensionParams } from '../../src/config.js';
import { manifest, run } from '../../src/checks/extensions/${id}.js';

test('${id} has the expected manifest', () => {
  assert.equal(manifest.id, '${id}');
  assert.equal(manifest.emits, '${signal ? 'signal' : 'lower_bound_chain'}');
});

test('${id} runs on the demo data', () => {
  const context = { ...makeContext(loadDataset()), params: extensionParams(manifest.id, manifest, {}) };
  const output = run(context);
  assert.ok(Array.isArray(output.${signal ? 'signals' : 'findings'}));
  // TODO: assert the results you expect, and add a case that must stay silent.
});
`;
}

export function scaffold(id, { signal = false, root = ROOT } = {}) {
  if (!/^[a-z][a-z0-9_]*$/.test(id ?? '')) throw new Error('id must be snake_case: lowercase letters, digits and underscores, starting with a letter');
  const source = join(root, 'src', 'checks', 'extensions', `${id}.js`);
  const test = join(root, 'test', 'extensions', `${id}.test.js`);
  for (const file of [source, test]) if (existsSync(file)) throw new Error(`${file} already exists`);
  mkdirSync(dirname(source), { recursive: true });
  mkdirSync(dirname(test), { recursive: true });
  writeFileSync(source, extensionSource(id, signal));
  writeFileSync(test, testSource(id, signal));
  return { source, test };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const signal = args.includes('--signal');
  const [id] = args.filter(a => !a.startsWith('--'));
  try {
    const { source, test } = scaffold(id, { signal });
    console.log(`created ${source}\ncreated ${test}`);
    console.log(`Next: fill in manifest and run, then enable it under checks.extensions in truth.config.json and run npm run check:validate`);
  } catch (error) {
    console.error(error.message);
    console.error('usage: npm run check:new -- <id> [--signal]');
    process.exit(1);
  }
}
