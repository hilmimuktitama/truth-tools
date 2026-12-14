// Deep-freeze a value so a finder cannot change the data other finders read.
// Maps get throwing mutators because Object.freeze does not protect them.
export function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function') || seen.has(value)) return value;
  seen.add(value);
  if (value instanceof Map) {
    for (const name of ['set', 'delete', 'clear']) {
      Object.defineProperty(value, name, { value() { throw new TypeError('this value is read-only'); } });
    }
    for (const [key, entry] of value) { deepFreeze(key, seen); deepFreeze(entry, seen); }
  } else if (value instanceof Set) {
    for (const name of ['add', 'delete', 'clear']) {
      Object.defineProperty(value, name, { value() { throw new TypeError('this value is read-only'); } });
    }
    for (const entry of value) deepFreeze(entry, seen);
  }
  if (typeof value !== 'function') for (const key of Reflect.ownKeys(value)) deepFreeze(value[key], seen);
  return Object.freeze(value);
}
