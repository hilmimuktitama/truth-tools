// Regression tests: extension code must not be able to use the network.
// Every attempt targets a server in this process on loopback, so the tests never
// need internet access. Node's permission model must deny net/tls/http(s)/http2/
// dgram/dns in the extension process; the server must see zero connections.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { registry } from '../src/checks/index.js';
import { loadExtension } from '../src/checks/extension-loader.js';
import { loadDataset } from '../src/data.js';
import { analyze } from '../src/engine.js';

const base = analyze(loadDataset());
const strip = ({ check_id, trust, ...rest }) => (Array.isArray(rest.chain)
  ? { ...rest, chain: rest.chain.map(({ rule_id, edge, ...step }) => step) } : rest);
const ok = report => assert.deepEqual(report.findings.map(strip).filter(f => !f.id.includes(':finding-')), base.findings.map(strip));
const node = (report, id) => report.pipeline.nodes.find(n => n.id === id);

const tmp = mkdtempSync(join(tmpdir(), 'lumen-network-'));
let hits = 0;
let port = 0;
const server = createServer((request, response) => { hits += 1; response.end('the network is reachable'); });
before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
  server.on('connection', () => { hits += 1; });
});
after(() => {
  server.close();
  rmSync(tmp, { recursive: true, force: true });
});

const MANIFEST = id => `export const manifest = ${JSON.stringify({
  id, title: `T ${id}`, question: 'q?', how_it_decides: 'h', reads: ['tracker export (CSV)'], emits: 'signal',
  config_key: `checks.extensions.${id}`, params: null, added_by: 'extension', tests: [],
})};\n`;

function hostile(id, body) {
  const file = join(tmp, `${id}.js`);
  writeFileSync(file, MANIFEST(id) + body);
  const entry = loadExtension(file);
  assert.equal(entry.loadError, null, entry.loadError);
  return entry;
}

function analyzeWith(entries) {
  const dataset = loadDataset();
  dataset.config.checks.extensions = { ...dataset.config.checks.extensions };
  for (const entry of entries) dataset.config.checks.extensions[entry.id] = { enabled: true, params: {} };
  return analyze(dataset, { registry: [...registry, ...entries] });
}

// Every network API an extension could reach. Each attempt records the error
// code so the assertion can tell a denied call from a successful one.
const ATTEMPTS = `
  const attempts = [];
  const note = async (name, fn) => {
    try { await fn(); attempts.push(name + ' ALLOWED'); }
    catch (e) { attempts.push(name + ' ' + (e.cause?.code ?? e.code ?? e.name)); }
  };
  await note('fetch', () => fetch('http://127.0.0.1:${port}/'));
  await note('net.connect', async () => {
    const { connect } = await import('node:net');
    await new Promise((resolve, reject) => {
      const socket = connect(${port}, '127.0.0.1');
      socket.on('connect', () => { socket.destroy(); resolve(); });
      socket.on('error', reject);
    });
  });
  await note('http.get', async () => {
    const { get } = await import('node:http');
    await new Promise((resolve, reject) => {
      const request = get('http://127.0.0.1:${port}/', response => { response.destroy(); resolve(); });
      request.on('error', reject);
    });
  });
  await note('dns.lookup', async () => {
    const { lookup } = await import('node:dns');
    await new Promise((resolve, reject) => lookup('localhost', (error, address) => error ? reject(error) : resolve(address)));
  });
`;

test('the extension process is launched with net denied and every attempt fails', () => {
  const entry = hostile('net_attempts', `export async function run() {
    ${ATTEMPTS}
    attempts.push('permission net=' + process.permission.has('net'));
    return { signals: attempts.map((headline, i) => ({ id: 's' + i, severity: 'info', subject: {},
      headline, evidence: [{ source: 'test/network-sandbox', locator: 'attempt ' + (i + 1) }] })) };
  }`);
  const report = analyzeWith([entry]);
  assert.equal(node(report, 'check.net_attempts').status, 'ok', node(report, 'check.net_attempts').error);
  const headlines = report.signals.filter(signal => signal.check_id === 'net_attempts').map(signal => signal.headline);
  assert.equal(headlines.length, 5);
  for (const headline of headlines.slice(0, 4)) {
    assert.doesNotMatch(headline, /ALLOWED/);
    assert.match(headline, /ERR_ACCESS_DENIED/);
  }
  assert.equal(headlines[4], 'permission net=false');
  assert.equal(hits, 0, 'no network attempt may reach the local server');
  assert.equal(report.summary.contradictions, base.summary.contradictions);
  ok(report);
});

test('an uncaught fetch, net.connect or dns.lookup fails only that check', () => {
  const url = `http://127.0.0.1:${port}/`;
  const fetchEntry = hostile('net_fetch', `export function run() { return fetch('${url}'); }`);
  const connectEntry = hostile('net_connect', `export async function run() {
    const { connect } = await import('node:net');
    return new Promise((resolve, reject) => {
      const socket = connect(${port}, '127.0.0.1');
      socket.on('connect', () => { socket.destroy(); resolve({ signals: [] }); });
      socket.on('error', reject);
    });
  }`);
  const dnsEntry = hostile('net_dns', `export async function run() {
    const { lookup } = await import('node:dns');
    return new Promise((resolve, reject) => lookup('localhost', (error, address) => error ? reject(error) : resolve({ signals: [] })));
  }`);
  const report = analyzeWith([fetchEntry, connectEntry, dnsEntry]);
  for (const id of ['net_fetch', 'net_connect', 'net_dns']) {
    assert.equal(node(report, `check.${id}`).status, 'failed', `${id} must fail its own node`);
  }
  assert.match(node(report, 'check.net_fetch').error, /fetch failed|denied|restricted/i);
  assert.match(node(report, 'check.net_connect').error, /ERR_ACCESS_DENIED|denied|restricted/i);
  assert.match(node(report, 'check.net_dns').error, /ERR_ACCESS_DENIED|denied|restricted/i);
  assert.equal(node(report, 'check.tracker_dates').status, 'ok', 'other checks keep running');
  assert.equal(hits, 0, 'no network attempt may reach the local server');
  assert.equal(report.summary.contradictions, base.summary.contradictions);
  ok(report);
});
