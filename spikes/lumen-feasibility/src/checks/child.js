// Entry point of the extension process (see sandbox.js). Reads one JSON request
// on stdin and writes one JSON result to file descriptor 3.
import { readFileSync, writeSync } from 'node:fs';

const NET_MODULES = /^node:(net|tls|http|https|http2|dgram|dns|dns\/promises)$/;
const denied = () => Object.assign(new Error('network access is denied in the extension process'), { code: 'ERR_ACCESS_DENIED' });
let registerHooks = null;
try { ({ registerHooks } = await import('node:module')); } catch { registerHooks = null; }

// The permission model denies the `net` scope (which covers tls, http(s), http2,
// dgram and dns) unless --allow-net is given, and sandbox.js never gives it.
// Older runtimes have no `net` scope, so they get this best-effort lint instead:
// it rejects imports of the network modules and replaces the global clients.
// The lint is not an OS sandbox; the permission model is.
function guardNetwork() {
  // Only trust the permission model when this runtime actually has the `net`
  // scope (the --allow-net flag); Node 24 knows the model but not the scope.
  let deniedByModel = false;
  try {
    deniedByModel = process.allowedNodeEnvironmentFlags.has('--allow-net') && process.permission?.has('net') === false;
  } catch { deniedByModel = false; }
  if (deniedByModel && !process.argv.includes('--lumen-net-guard')) return 'permission-model';
  if (typeof registerHooks === 'function') {
    registerHooks({ resolve(specifier, context, next) {
      if (NET_MODULES.test(specifier)) throw denied();
      return next(specifier, context);
    } });
  }
  for (const name of ['fetch', 'WebSocket', 'EventSource']) {
    if (name in globalThis) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value() { throw denied(); } });
  }
  return 'lint';
}
guardNetwork();

function reply(message) {
  let bytes;
  try {
    bytes = Buffer.from(JSON.stringify(message));
  } catch (error) {
    bytes = Buffer.from(JSON.stringify({ ok: false, error: `result could not be serialised: ${error.message}` }));
  }
  for (let offset = 0; offset < bytes.length;) {
    try {
      offset += writeSync(3, bytes, offset);
    } catch (error) {
      if (error.code !== 'EAGAIN') throw error;
    }
  }
  process.exit(0);
}
const describe = error => (error instanceof Error ? error.message : String(error));
process.on('uncaughtException', error => reply({ ok: false, error: describe(error) }));
process.on('unhandledRejection', error => reply({ ok: false, error: describe(error) }));

try {
  const request = JSON.parse(readFileSync(0, 'utf8'));
  if (request.mode === 'manifest') {
    const mod = await import(request.file);
    reply({ ok: true, manifest: mod.manifest ?? null, hasRun: typeof mod.run === 'function' });
  } else {
    // Load our own helpers first, then the extension.
    const { makeContext } = await import('./context.js');
    const { deepFreeze } = await import('./freeze.js');
    const mod = await import(request.file);
    if (typeof mod.run !== 'function') throw new Error('module does not export run(context)');
    const dataset = { ...request.dataset, byId: new Map(request.dataset.items.map(item => [item.id, item])) };
    const context = { ...makeContext(dataset, { exportFile: request.exportFile }), params: request.params };
    reply({ ok: true, output: (await mod.run(deepFreeze(context))) ?? null });
  }
} catch (error) {
  reply({ ok: false, error: describe(error) });
}
