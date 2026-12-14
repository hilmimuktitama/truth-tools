// Config path syntax: dot notation plus `rules[<id>]` (a rule id) or `[n]` (an index).
// Example: rules[R-QA].params.days, checks.extensions.stale_export.params.max_age_days
import { isDeepStrictEqual } from 'node:util';

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function parsePath(text) {
  const tokens = [];
  const source = String(text ?? '').trim();
  if (!source) return tokens;
  const re = /([^.[\]]+)|\[([^\]]+)\]|(\.)/g;
  let rest = source;
  let consumed = 0;
  for (const m of source.matchAll(re)) {
    if (m.index !== consumed) throw new Error(`cannot read path ${JSON.stringify(source)}`);
    consumed = m.index + m[0].length;
    if (m[1] !== undefined) tokens.push({ key: m[1] });
    else if (m[2] !== undefined) tokens.push({ at: m[2] });
  }
  if (consumed !== source.length || /(^\.|\.\.|\.$)/.test(source)) throw new Error(`cannot read path ${JSON.stringify(source)}`);
  return tokens;
}

/** Index of the array item a bracket token names: an item id first, then a number. */
function indexIn(array, at) {
  const byId = array.findIndex(item => isObject(item) && item.id === at);
  if (byId >= 0) return byId;
  return /^\d+$/.test(at) && Number(at) < array.length ? Number(at) : -1;
}

/** Walk a path. Returns { found, value, parent, slot, normalized } where slot is the key/index in parent. */
export function resolve(root, tokens) {
  let node = root;
  let parent = null;
  let slot = null;
  const parts = [];
  for (const [i, token] of tokens.entries()) {
    const last = i === tokens.length - 1;
    if (token.key !== undefined) {
      if (!isObject(node)) throw new Error(`${parts.join('') || 'config'} is not an object, so it has no key ${token.key}`);
      parts.push(parts.length ? `.${token.key}` : token.key);
      parent = node; slot = token.key;
      if (!Object.hasOwn(node, token.key)) {
        if (!last) return { found: false, parent: null, slot, normalized: formatRest(parts, tokens.slice(i + 1)) };
        return { found: false, value: undefined, parent, slot, normalized: parts.join('') };
      }
      node = node[token.key];
    } else {
      if (!Array.isArray(node)) throw new Error(`${parts.join('') || 'config'} is not a list, so [${token.at}] does not apply`);
      const index = indexIn(node, token.at);
      const item = node[index];
      parts.push(isObject(item) && typeof item.id === 'string' ? `[${item.id}]` : `[${index >= 0 ? index : token.at}]`);
      parent = node; slot = index;
      if (index < 0) {
        if (!last) return { found: false, parent: null, slot, normalized: formatRest(parts, tokens.slice(i + 1)) };
        return { found: false, value: undefined, parent, slot: null, normalized: parts.join('') };
      }
      node = node[index];
    }
  }
  return { found: true, value: node, parent, slot, normalized: parts.join('') };
}

function formatRest(parts, rest) {
  return parts.join('') + rest.map(t => (t.key !== undefined ? `.${t.key}` : `[${t.at}]`)).join('');
}

export function getPath(config, path) {
  const tokens = parsePath(path);
  return resolve(config, tokens);
}

/** Set a value. Creates missing object keys. Returns { normalized, before } (before is null when the path was absent). */
export function setPath(config, path, value) {
  const tokens = parsePath(path);
  if (!tokens.length) throw new Error('a path is required');
  let node = config;
  const parts = [];
  for (const [i, token] of tokens.entries()) {
    const last = i === tokens.length - 1;
    if (token.key !== undefined) {
      if (!isObject(node)) throw new Error(`${parts.join('') || 'config'} is not an object, so it has no key ${token.key}`);
      parts.push(parts.length ? `.${token.key}` : token.key);
      if (last) {
        const before = Object.hasOwn(node, token.key) ? node[token.key] : null;
        node[token.key] = value;
        return { normalized: parts.join(''), before };
      }
      if (!Object.hasOwn(node, token.key)) node[token.key] = {};
      node = node[token.key];
    } else {
      if (!Array.isArray(node)) throw new Error(`${parts.join('') || 'config'} is not a list, so [${token.at}] does not apply`);
      const index = indexIn(node, token.at);
      if (index < 0) throw new Error(`${parts.join('')} has no item ${token.at}; use "rules add" to create a rule`);
      parts.push(isObject(node[index]) && typeof node[index].id === 'string' ? `[${node[index].id}]` : `[${index}]`);
      if (last) {
        const before = node[index];
        node[index] = value;
        return { normalized: parts.join(''), before };
      }
      node = node[index];
    }
  }
  throw new Error('unreachable');
}

/** Remove a key or list item. Returns { normalized, before }. */
export function unsetPath(config, path) {
  const tokens = parsePath(path);
  if (!tokens.length) throw new Error('a path is required');
  const hit = resolve(config, tokens);
  if (!hit.found) throw new Error(`path ${path} does not exist`);
  if (Array.isArray(hit.parent)) hit.parent.splice(hit.slot, 1);
  else delete hit.parent[hit.slot];
  return { normalized: hit.normalized, before: hit.value };
}

/**
 * Leaf-level differences between two config values. Absent values are `null`.
 * Rules are matched by id, so a changed days value reads `rules[R-QA].params.days`.
 */
export function diffPaths(before, after, prefix = '') {
  if (isDeepStrictEqual(before, after)) return [];
  const join = key => (prefix ? `${prefix}.${key}` : key);
  if (isObject(before) && isObject(after)) {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(key => {
      if (!Object.hasOwn(before, key)) return [{ path: join(key), before: null, after: after[key] }];
      if (!Object.hasOwn(after, key)) return [{ path: join(key), before: before[key], after: null }];
      return diffPaths(before[key], after[key], join(key));
    });
  }
  if (Array.isArray(before) && Array.isArray(after) && [...before, ...after].every(i => isObject(i) && typeof i.id === 'string')) {
    const ids = [...new Set([...before.map(i => i.id), ...after.map(i => i.id)])];
    return ids.flatMap(id => {
      const a = before.find(i => i.id === id);
      const b = after.find(i => i.id === id);
      const at = `${prefix}[${id}]`;
      if (!a) return [{ path: at, before: null, after: b }];
      if (!b) return [{ path: at, before: a, after: null }];
      return diffPaths(a, b, at);
    });
  }
  return [{ path: prefix, before: before ?? null, after: after ?? null }];
}

/** Apply one logged change (after === null means removed) to a config. Used to rebuild the expected config. */
export function applyChange(config, { path, after }) {
  if (!path) return;
  const tokens = parsePath(path);
  const hit = resolve(config, tokens);
  if (after === null) {
    if (hit.found) unsetPath(config, path);
    return;
  }
  const last = tokens.at(-1);
  if (!hit.found && last.at !== undefined && Array.isArray(hit.parent)) hit.parent.push(after);
  else setPath(config, path, after);
}
