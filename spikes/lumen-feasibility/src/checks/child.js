// Entry point of the extension process (see sandbox.js). Reads one JSON request
// on stdin and writes one JSON result to file descriptor 3.
import { readFileSync, writeSync } from 'node:fs';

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
