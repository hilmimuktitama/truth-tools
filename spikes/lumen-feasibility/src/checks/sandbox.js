// Runs extension code in a separate Node process started with the permission
// model: no file writes, no child processes, no workers, no addons, no network
// (the model denies `net` unless --allow-net is passed, and this file never
// passes it), and file reads only for this spike's source, its dependencies and
// the extension file. The parent waits synchronously, so analyze() stays
// synchronous. A crash, an out-of-memory exit, a timeout or a flood of output
// becomes a plain error.
// Imports only Node built-ins so the config loader can use it without a cycle.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SPIKE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_TIMEOUT_MS = 10_000;
export const MAX_RESULT_BYTES = 8 * 1024 * 1024;
const CHILD = join(SPIKE_ROOT, 'src', 'checks', 'child.js');
const PERMISSION_FLAG = process.allowedNodeEnvironmentFlags.has('--permission') ? '--permission' : '--experimental-permission';
// A runtime that does not know --allow-net has no `net` permission scope, so the
// child adds its best-effort network lint. Never add --allow-net to the arguments.
const NET_GUARD = process.allowedNodeEnvironmentFlags.has('--allow-net') ? [] : ['--lumen-net-guard'];

/** True inside the extension process, where the registry must not spawn further processes. */
export const insideSandbox = process.argv.includes('--lumen-sandbox');

const real = path => realpathSync(path);

/**
 * @param {{mode: 'manifest'|'run', file: string, [key: string]: unknown}} request must be JSON-serialisable
 * @returns {{ok: true, ...} | {ok: false, error: string}} never throws
 */
export function runIsolated(request, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  try {
    const file = real(resolve(SPIKE_ROOT, request.file));
    const reads = ['src', 'node_modules', 'package.json', 'truth.config.schema.json'].map(p => real(join(SPIKE_ROOT, p)));
    const result = spawnSync(process.execPath, [
      PERMISSION_FLAG, ...[...reads, file].map(p => `--allow-fs-read=${p}`),
      '--max-old-space-size=128', real(CHILD), '--lumen-sandbox', ...NET_GUARD,
    ], {
      input: JSON.stringify({ ...request, file: pathToFileURL(file).href }),
      stdio: ['pipe', 'ignore', 'ignore', 'pipe'], env: {}, cwd: SPIKE_ROOT,
      timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: MAX_RESULT_BYTES,
    });
    if (result.error?.code === 'ETIMEDOUT') return { ok: false, error: `timed out after ${timeoutMs} ms` };
    if (result.error?.code === 'ENOBUFS') return { ok: false, error: 'extension output is larger than the limit' };
    if (result.error) return { ok: false, error: `could not run the extension: ${result.error.message}` };
    const raw = result.output?.[3]?.toString('utf8') ?? '';
    if (!raw) {
      const how = result.signal ? `signal ${result.signal}` : `exit code ${result.status}`;
      return { ok: false, error: `extension process ended without a result (${how})` };
    }
    return JSON.parse(raw);
  } catch (error) {
    return { ok: false, error: `could not run the extension: ${error.message}` };
  }
}
