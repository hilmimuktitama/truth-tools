// The only JSON Schema features an extension may use in manifest.params.
// The parent checks this on plain data BEFORE any Ajv compile, so a hostile
// schema (a ReDoS pattern, a $ref chain, $data, ...) is never compiled.
// Imports nothing.
const ALLOWED = new Set(['type', 'properties', 'required', 'additionalProperties', 'enum', 'minimum', 'maximum', 'minLength', 'maxLength', 'default', 'description']);
const TYPES = new Set(['object', 'string', 'integer', 'number', 'boolean']);
export const MAX_DEPTH = 4;
export const MAX_LENGTH_CAP = 1000;
const isPrimitive = v => v === null || ['string', 'number', 'boolean'].includes(typeof v);
const isPlain = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** @returns {string|null} a problem description, or null when the schema is inside the subset */
export function checkParamsSchema(schema, depth = 1, path = 'params') {
  if (!isPlain(schema)) return `${path} must be an object`;
  if (depth > MAX_DEPTH) return `${path} nests deeper than ${MAX_DEPTH} levels`;
  if (depth === 1 && schema.type !== 'object') return 'params must describe an object (type: "object")';
  for (const key of Object.keys(schema)) {
    if (!ALLOWED.has(key)) return `${path} uses "${key}", which extension schemas may not use (allowed: ${[...ALLOWED].join(', ')})`;
  }
  if (!TYPES.has(schema.type)) return `${path}.type must be one of ${[...TYPES].join(', ')}`;
  if (schema.type === 'object') {
    if (schema.additionalProperties !== false) return `${path} must set additionalProperties to false`;
    const props = schema.properties ?? {};
    if (!isPlain(props)) return `${path}.properties must be an object`;
    const names = Object.keys(props);
    if (names.length > 20) return `${path} has more than 20 properties`;
    for (const name of names) {
      if (!/^[a-z][a-z0-9_]{0,39}$/.test(name)) return `${path}.${name} is not a snake_case name`;
      const problem = checkParamsSchema(props[name], depth + 1, `${path}.${name}`);
      if (problem) return problem;
    }
    if (schema.required !== undefined && (!Array.isArray(schema.required) || schema.required.some(r => !names.includes(r)))) {
      return `${path}.required must list declared properties`;
    }
  } else if (schema.properties !== undefined || schema.required !== undefined || schema.additionalProperties !== undefined) {
    return `${path} uses object keywords on a ${schema.type}`;
  }
  for (const key of ['minimum', 'maximum']) {
    if (schema[key] !== undefined && !Number.isFinite(schema[key])) return `${path}.${key} must be a number`;
  }
  for (const key of ['minLength', 'maxLength']) {
    if (schema[key] !== undefined && !(Number.isInteger(schema[key]) && schema[key] >= 0 && schema[key] <= MAX_LENGTH_CAP)) {
      return `${path}.${key} must be an integer from 0 to ${MAX_LENGTH_CAP}`;
    }
  }
  if (schema.enum !== undefined && (!Array.isArray(schema.enum) || schema.enum.length > 50 || !schema.enum.every(isPrimitive))) {
    return `${path}.enum must be a list of at most 50 plain values`;
  }
  if (schema.default !== undefined && !isPrimitive(schema.default)) return `${path}.default must be a plain value`;
  if (schema.description !== undefined && typeof schema.description !== 'string') return `${path}.description must be text`;
  return null;
}
