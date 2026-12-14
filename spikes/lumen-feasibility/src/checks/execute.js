// Runs one finder and returns its raw output as untrusted data.
//   - extension finders run in a sandboxed child process (node --permission, timeout)
//   - core finders run in this isolate on a frozen private copy of the data
// Neither kind can change what the other finders or the checker see.
import { runIsolated } from './sandbox.js';
import { exportFileOf, makeContext } from './context.js';
import { deepFreeze } from './freeze.js';

/** @returns {{ok: true, output: unknown} | {ok: false, error: string}} never throws */
export function executeCheck(entry, dataset, params, { timeoutMs } = {}) {
  try {
    const exportFile = exportFileOf(dataset);
    if (entry.isolated) {
      const { byId, ...plain } = dataset;
      const result = runIsolated({ mode: 'run', file: entry.file, dataset: plain, params, exportFile }, { timeoutMs });
      return result.ok ? { ok: true, output: result.output } : { ok: false, error: result.error };
    }
    const context = { ...makeContext(structuredClone(dataset), { exportFile }), params: structuredClone(params ?? null) };
    return { ok: true, output: entry.run(deepFreeze(context)) };
  } catch (error) {
    return { ok: false, error: error?.message ?? String(error) };
  }
}

