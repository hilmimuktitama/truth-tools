import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import schema from '../truth.config.schema.json' with { type: 'json' };
import { extensionById } from './checks/extension-loader.js';
import { checkParamsSchema } from './checks/schema-subset.js';

const ajv = new Ajv2020({ allErrors: true, ownProperties: true });
addFormats(ajv, ['date']);
const validate = ajv.compile(schema);

function describe({ template, params }) {
  const { days, applies_to, into_types, milestone_ids } = params;
  if (template === 'freeze_before') {
    return `A ${days}-day code freeze applies after each direct prerequisite of ${milestone_ids.join(', ')}.`;
  }
  if (applies_to === 'into_non_milestones') {
    return `A ${days}-day handoff buffer applies before a non-milestone can start after any prerequisite finishes.`;
  }
  return `A ${days}-day handoff buffer applies after each prerequisite for items of type ${into_types.join(', ')}.`;
}

const NO_PARAMS = { type: 'object', additionalProperties: false };

/** Validate one extension's params against its manifest schema. Returns the params with schema defaults applied. */
export function extensionParams(id, manifest, params = {}) {
  const paramsAjv = new Ajv2020({ allErrors: true, useDefaults: true });
  addFormats(paramsAjv, ['date']);
  const copy = structuredClone(params);
  let check;
  const problem = manifest?.params ? checkParamsSchema(manifest.params) : null;
  if (problem) throw new Error(`invalid params schema for extension ${id}: ${problem}`);
  try {
    check = paramsAjv.compile(manifest?.params ?? NO_PARAMS);
  } catch (error) {
    throw new Error(`invalid params schema for extension ${id}: ${error.message}`);
  }
  if (!check(copy)) {
    throw new Error(`invalid params for extension ${id}: ${paramsAjv.errorsText(check.errors, { dataVar: 'params' })}`);
  }
  return copy;
}

export function applies(rule, item) {
  if (item.status === 'done') return false;
  const p = rule.params;
  if (rule.template === 'freeze_before') return p.milestone_ids.includes(item.id);
  return p.applies_to === 'into_non_milestones' ? !item.isMilestone : p.into_types.includes(item.type);
}

export function compileConfig(config) {
  if (!validate(config)) {
    const unknown = validate.errors.filter(e => e.keyword === 'additionalProperties')
      .map(({ instancePath, params }) => {
        const parent = instancePath.replace(/\/(\d+)/g, '[$1]').replaceAll('/', '.');
        return (parent ? parent.slice(1) + '.' : '') + params.additionalProperty;
      });
    if (unknown.length) throw new Error(`unknown config keys: ${unknown.join(', ')}`);
    throw new Error(`invalid config: ${ajv.errorsText(validate.errors, { dataVar: 'config' })}`);
  }
  const seen = new Set();
  const rules = config.rules.map(rule => {
    if (seen.has(rule.id)) throw new Error(`invalid duplicate rule id ${rule.id}`);
    seen.add(rule.id);
    return { ...rule, plain_english: describe(rule) };
  });
  const checks = { min_miss_days: schema.properties.checks.properties.min_miss_days.default, ...config.checks };
  if (config.checks.extensions) {
    const unknownIds = Object.keys(config.checks.extensions).filter(id => !extensionById.has(id));
    if (unknownIds.length) {
      throw new Error(`unknown config keys: ${unknownIds.map(id => `checks.extensions.${id}`).join(', ')}`);
    }
    checks.extensions = Object.fromEntries(Object.entries(config.checks.extensions).map(([id, setting]) => [
      id, { ...setting, params: extensionParams(id, extensionById.get(id).manifest, setting.params) },
    ]));
  }
  return { ...config, checks, rules };
}
