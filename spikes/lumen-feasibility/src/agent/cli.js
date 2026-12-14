// The `truth` command line. main() is pure: it returns { code, out } and never exits,
// so tests can call it in-process. Exit codes: 0 ok, 1 rejected, 2 usage error.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { registry } from '../checks/index.js';
import { checkConfig } from '../checks/pipeline.js';
import { readLog } from './changelog.js';
import { files, readConfig, validateConfig, writeConfig } from './config-io.js';
import { diffPaths, getPath, parsePath, setPath, unsetPath } from './paths.js';
import { runAnalysis } from './run.js';

const SPIKE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const USAGE = `usage: truth <command> [--json] [--actor <name>] [--root <dir>]
  run | status | explain <finding-id> | schema | history [--limit n]
  config get [path] | config set <path> <json> --reason "<text>" | config unset <path> --reason "<text>"
  rules list | rules add <json> | rules update <id> <json> | rules remove <id>     (writes need --reason)
  checks list | checks enable <id> | checks disable <id>                            (writes need --reason)
  checks new <id> [--signal] | checks validate
exit codes: 0 ok, 1 rejected, 2 usage error`;

class Usage extends Error {}
const usage = message => { throw new Usage(message); };

const VALUE_FLAGS = new Set(['actor', 'reason', 'limit', 'root']);
const BOOL_FLAGS = new Set(['json', 'signal']);

export function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { positional.push(arg); continue; }
    const [name, inline] = arg.slice(2).split(/=(.*)/s, 2);
    if (BOOL_FLAGS.has(name)) flags[name] = true;
    else if (VALUE_FLAGS.has(name)) {
      const value = inline ?? argv[++i];
      if (value === undefined) usage(`--${name} needs a value`);
      flags[name] = value;
    } else usage(`unknown option --${name}`);
  }
  return { flags, positional };
}

const reject = (...errors) => ({ code: 1, data: { ok: false, errors }, text: `rejected:\n${errors.map(e => `  - ${e}`).join('\n')}` });
const done = (data, text) => ({ code: 0, data: { ok: true, ...data }, text });
const pretty = value => JSON.stringify(value, null, 2);
const parseJson = (text, what) => {
  try {
    return JSON.parse(text);
  } catch {
    return usage(`${what} must be JSON (quote strings, for example '"text"'): ${text}`);
  }
};

function needReason(flags) {
  return flags.reason?.trim() ? null : reject('a write needs --reason "<text>"');
}

/** Read the config, apply `change(config)`, then validate and write it atomically. */
function mutate(ctx, command, change) {
  const missing = needReason(ctx.flags);
  if (missing) return missing;
  let current;
  try {
    current = readConfig(ctx.root);
  } catch (error) {
    return reject(`could not read truth.config.json: ${error.message}`);
  }
  const config = structuredClone(current.config);
  let result;
  try {
    result = change(config);
  } catch (error) {
    if (error instanceof Usage) throw error;
    return reject(error.message);
  }
  if (result.reject) return reject(result.reject);
  if (!result.edits.length) return done({ changed: false, entries: [] }, 'no change: the config already has this value');
  const written = writeConfig(ctx.root, config, { edits: result.edits, command, actor: ctx.actor, reason: ctx.flags.reason.trim() });
  if (!written.ok) return reject(...written.errors);
  return done({ changed: true, config_sha256: written.config_sha256, entries: written.entries },
    `wrote truth.config.json (${written.entries.length} ${written.entries.length === 1 ? 'change' : 'changes'} logged)\n${written.entries.map(e => `  ${e.path}: ${JSON.stringify(e.before)} -> ${JSON.stringify(e.after)}`).join('\n')}`);
}

function loadReport(ctx) {
  const path = files(ctx.root).report;
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8'));
}
const needRun = () => reject('no report yet: run `truth run` first');

const cmd = {};

cmd.run = ctx => {
  const result = runAnalysis(ctx.root);
  if (!result.ok) return reject(...result.errors);
  const { report } = result;
  const failed = report.pipeline.nodes.filter(n => n.type === 'check' && n.status === 'failed');
  const count = report.changes;
  const lines = report.findings.map(f => `${f.id} · ${f.headline}`);
  lines.push(`wrote ${join(ctx.root, 'out', 'report.md')}`, `wrote ${join(ctx.root, 'out', 'report.json')}`, `snapshot ${result.snapshot}`);
  lines.push(`${report.summary.contradictions} contradictions, ${report.signals.length} signals, ${failed.length} failed checks, `
    + `${count.config.length} config changes (${result.directEdits} direct edits), ${count.verdicts.length} verdict changes`);
  return done({
    generated_at: report.meta.generated_at, summary: report.summary, signals: report.signals.length,
    failed_nodes: failed.map(n => ({ id: n.id, error: n.error })), report: 'out/report.json', markdown: 'out/report.md',
    snapshot: result.snapshot, direct_edits: result.directEdits,
    changes: { config: count.config.length, inputs: count.inputs.length, verdicts: count.verdicts.length },
  }, lines.join('\n'));
};

cmd.status = ctx => {
  const report = loadReport(ctx);
  if (!report) return needRun();
  const failed = report.pipeline.nodes.filter(n => n.type === 'check' && n.status === 'failed');
  const changes = report.changes ?? { previous_run: null, config: [], inputs: [], verdicts: [] };
  const data = {
    generated_at: report.meta.generated_at, summary: report.summary,
    failed_nodes: failed.map(n => ({ id: n.id, title: n.title, error: n.error })),
    signals: report.signals.map(s => ({ id: s.id, check_id: s.check_id, severity: s.severity, headline: s.headline })),
    changes: {
      previous_run: changes.previous_run, config: changes.config.length, inputs: changes.inputs.length,
      verdicts: changes.verdicts.length, config_without_reason: changes.config.filter(c => c.reason === null).length,
    },
  };
  const s = report.summary;
  const text = [
    `as of ${report.meta.today} (run ${data.generated_at})`,
    `${s.contradictions} contradictions · ${s.below_threshold} below threshold · ${s.no_contradiction_found} no contradiction found · ${s.unknown} unknown · ${s.check_failed} could not be verified`,
    `${data.signals.length} signals · ${failed.length} failed checks${failed.map(n => `\n  ${n.id}: ${n.error}`).join('')}`,
    `since the last run: ${data.changes.config} config changes (${data.changes.config_without_reason} without a reason), ${data.changes.inputs} input changes, ${data.changes.verdicts} verdict changes`,
  ].join('\n');
  return done(data, text);
};

cmd.explain = (ctx, [id]) => {
  if (!id) usage('explain needs a finding id');
  const report = loadReport(ctx);
  if (!report) return needRun();
  const finding = report.findings.find(f => f.id === id);
  if (!finding) return { code: 1, data: { ok: false, errors: [`no finding ${id}`], available: report.findings.map(f => f.id) }, text: `rejected:\n  - no finding ${id}\n  known: ${report.findings.map(f => f.id).join(', ')}` };
  const used = new Set((finding.certificate?.steps ?? []).filter(s => s.kind === 'rule').map(s => s.rule));
  const rules = report.rules.filter(r => used.has(r.id)).map(r => ({ id: r.id, config_path: `rules[${r.id}]`, template: r.template, params: r.params, plain_english: r.plain_english }));
  const data = {
    id: finding.id, verdict: verdictName(finding), headline: finding.headline, check_id: finding.check_id, trust: finding.trust,
    subject: finding.subject, misses_by_days: finding.misses_by_days, earliest_possible: finding.earliest_possible,
    chain: finding.chain, rules_used: rules, attribution: finding.attribution, options: finding.options,
    unknowns: finding.unknowns, checker: finding.checker,
  };
  const lines = [`${finding.id} · ${finding.headline}`, `${finding.subject.item} · ${finding.subject.title} · committed ${finding.subject.committed_date ?? 'unknown'} (${finding.subject.source})`];
  for (const step of finding.chain) lines.push(`  ${step.step}. ${step.date} · ${step.item} — ${step.detail}`);
  if (finding.chain.length) {
    const a = finding.attribution;
    lines.push(`  time: ${a.hard_fact_days} days waiting, ${a.rule_days} days of rules, ${a.estimate_days} days of work`);
  }
  for (const r of rules) lines.push(`  rule ${r.id} (${r.config_path}): ${r.plain_english}`);
  for (const o of [...finding.options.decide_now, ...finding.options.replan]) lines.push(`  option: ${o.text}`);
  return done(data, lines.join('\n'));
};

function verdictName(f) {
  if (f.status === 'check_failed') return 'check_failed';
  if (f.status === 'unknown') return 'unknown';
  if (f.status === 'below_threshold') return 'below_threshold';
  return f.kind === 'no_contradiction_found' ? 'no_contradiction_found' : 'contradiction';
}

cmd.schema = () => {
  const schema = JSON.parse(readFileSync(join(SPIKE_ROOT, 'truth.config.schema.json'), 'utf8'));
  return done({ schema }, pretty(schema));
};

cmd.history = ctx => {
  const limit = ctx.flags.limit === undefined ? Infinity : Number(ctx.flags.limit);
  if (!(limit >= 1) || (limit !== Infinity && !Number.isInteger(limit))) usage('--limit must be a whole number of 1 or more');
  const entries = readLog(files(ctx.root).changelog).reverse().slice(0, limit);
  const text = entries.map(e => `${e.ts} ${e.actor} ${e.source} ${e.command}${e.path ? ` ${e.path}: ${JSON.stringify(e.before)} -> ${JSON.stringify(e.after)}` : ''} · ${e.reason ?? 'NO REASON GIVEN'}`).join('\n') || 'no history yet';
  return done({ entries }, text);
};

const config = {};
cmd.config = (ctx, [sub, ...rest]) => {
  if (!config[sub]) usage('config needs get, set or unset');
  return config[sub](ctx, rest);
};

config.get = (ctx, [path = '']) => {
  const { config: value } = readConfig(ctx.root);
  let hit;
  try {
    hit = getPath(value, path);
  } catch (error) {
    return reject(error.message);
  }
  if (!hit.found) return reject(`path ${path} does not exist`);
  return done({ path: hit.normalized, value: hit.value }, pretty(hit.value));
};

config.set = (ctx, [path, json]) => {
  if (!path || json === undefined) usage('config set needs <path> <json>');
  const value = parseJson(json, 'the value');
  return mutate(ctx, 'config set', cfg => {
    const { normalized, before } = setPath(cfg, path, value);
    const same = JSON.stringify(before) === JSON.stringify(value);
    return { edits: same ? [] : [{ path: normalized, before, after: value }] };
  });
};

config.unset = (ctx, [path]) => {
  if (!path) usage('config unset needs <path>');
  return mutate(ctx, 'config unset', cfg => {
    const { normalized, before } = unsetPath(cfg, path);
    return { edits: [{ path: normalized, before, after: null }] };
  });
};

const rules = {};
cmd.rules = (ctx, [sub, ...rest]) => {
  if (!rules[sub]) usage('rules needs list, add, update or remove');
  return rules[sub](ctx, rest);
};

rules.list = ctx => {
  const check = validateConfig(readConfig(ctx.root).config);
  if (!check.ok) return reject(...check.errors);
  const list = check.compiled.rules.map(({ id, template, params, plain_english }) => ({ id, template, params, plain_english }));
  return done({ rules: list }, list.map(r => `${r.id} · ${r.plain_english}`).join('\n') || 'no rules');
};

rules.add = (ctx, [json]) => {
  if (json === undefined) usage('rules add needs <json> with id, template and params');
  const rule = parseJson(json, 'the rule');
  return mutate(ctx, 'rules add', cfg => {
    if (!rule || typeof rule.id !== 'string') return { reject: 'a rule needs a text "id"' };
    if (cfg.rules.some(r => r.id === rule.id)) return { reject: `rule ${rule.id} already exists; use "rules update"` };
    cfg.rules.push(rule);
    return { edits: [{ path: `rules[${rule.id}]`, before: null, after: rule }] };
  });
};

rules.update = (ctx, [id, json]) => {
  if (!id || json === undefined) usage('rules update needs <id> <json>');
  const patch = parseJson(json, 'the change');
  return mutate(ctx, 'rules update', cfg => {
    const index = cfg.rules.findIndex(r => r.id === id);
    if (index < 0) return { reject: `no rule ${id}` };
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { reject: 'the change must be a JSON object' };
    if (patch.id !== undefined && patch.id !== id) return { reject: 'a rule id cannot change; remove the rule and add a new one' };
    const old = cfg.rules[index];
    // Top-level keys replace; `params` merges key by key. Use "config unset" to drop a param.
    const next = { ...old, ...patch, params: { ...old.params, ...(patch.params ?? {}) } };
    cfg.rules[index] = next;
    return { edits: diffPaths(old, next, `rules[${id}]`) };
  });
};

rules.remove = (ctx, [id]) => {
  if (!id) usage('rules remove needs <id>');
  return mutate(ctx, 'rules remove', cfg => {
    const index = cfg.rules.findIndex(r => r.id === id);
    if (index < 0) return { reject: `no rule ${id}` };
    const [old] = cfg.rules.splice(index, 1);
    return { edits: [{ path: `rules[${id}]`, before: old, after: null }] };
  });
};

const checks = {};
cmd.checks = (ctx, [sub, ...rest]) => {
  if (!checks[sub]) usage('checks needs list, enable, disable, new or validate');
  return checks[sub](ctx, rest);
};

checks.list = ctx => {
  const check = validateConfig(readConfig(ctx.root).config);
  if (!check.ok) return reject(...check.errors);
  const dataset = { config: check.compiled };
  const list = registry.map(entry => {
    if (!entry.manifest) return { id: entry.id, title: entry.id, added_by: entry.added_by, emits: null, enabled: false, config_key: `checks.extensions.${entry.id}`, params: null, load_error: entry.loadError };
    const c = checkConfig(dataset, entry);
    return { id: entry.id, title: entry.manifest.title, added_by: entry.added_by, emits: entry.manifest.emits, enabled: c.enabled, config_key: c.key, params: c.params, load_error: null };
  });
  return done({ checks: list }, list.map(c => `${c.enabled ? 'on ' : 'off'} ${c.id} (${c.added_by}, ${c.emits ?? 'broken'}) · ${c.title}${c.load_error ? ` · ${c.load_error}` : ''}`).join('\n'));
};

function toggle(ctx, [id], enabled) {
  if (!id) usage(`checks ${enabled ? 'enable' : 'disable'} needs <id>`);
  return mutate(ctx, `checks ${enabled ? 'enable' : 'disable'}`, cfg => {
    const entry = registry.find(e => e.id === id);
    if (!entry) return { reject: `no check ${id}; known: ${registry.map(e => e.id).join(', ')}` };
    if (!entry.manifest) return { reject: `check ${id} did not load: ${entry.loadError}` };
    if (entry.added_by === 'core') {
      const key = entry.manifest.config_key.split('.').pop();
      const before = cfg.checks[key];
      cfg.checks[key] = enabled;
      return { edits: before === enabled ? [] : [{ path: `checks.${key}`, before: before ?? null, after: enabled }] };
    }
    cfg.checks.extensions ??= {};
    const existing = cfg.checks.extensions[id];
    if (!existing) {
      if (!enabled) return { edits: [] };
      cfg.checks.extensions[id] = { enabled: true, params: {} };
      return { edits: [{ path: `checks.extensions.${id}`, before: null, after: cfg.checks.extensions[id] }] };
    }
    if (existing.enabled === enabled) return { edits: [] };
    existing.enabled = enabled;
    return { edits: [{ path: `checks.extensions.${id}.enabled`, before: !enabled, after: enabled }] };
  });
}
checks.enable = (ctx, args) => toggle(ctx, args, true);
checks.disable = (ctx, args) => toggle(ctx, args, false);

checks.new = async (ctx, [id]) => {
  if (!id) usage('checks new needs <id>');
  const { scaffold } = await import('../../tools/check-new.js');
  try {
    const made = scaffold(id, { signal: ctx.flags.signal === true });
    const created = [made.source, made.test].map(p => relative(SPIKE_ROOT, p));
    return done({ created }, `${created.map(p => `created ${p}`).join('\n')}\nNext: fill in manifest and run, enable it with \`truth checks enable ${id} --reason "..."\`, then run \`truth checks validate\``);
  } catch (error) {
    return reject(error.message);
  }
};

checks.validate = async () => {
  const { validateAll } = await import('../../tools/check-validate.js');
  const results = validateAll();
  const bad = results.filter(r => r.problems.length);
  const text = [...results.map(r => `${r.problems.length ? 'FAIL' : 'ok  '} ${r.id}${r.problems.map(p => `\n       - ${p}`).join('')}`),
    bad.length ? `${bad.length} of ${results.length} checks failed validation` : `all ${results.length} checks valid`].join('\n');
  return { code: bad.length ? 1 : 0, data: { ok: !bad.length, results: results.map(({ id, file, problems }) => ({ id, file, problems })) }, text };
};

export async function main(argv, { env = process.env } = {}) {
  let flags = {};
  let json = argv.includes('--json');
  try {
    const parsed = parseArgs(argv);
    flags = parsed.flags;
    json = flags.json === true;
    const [command, ...args] = parsed.positional;
    if (!command || !cmd[command]) usage(command ? `unknown command ${command}` : 'no command given');
    const ctx = { flags, root: flags.root ?? env.TRUTH_ROOT ?? SPIKE_ROOT, actor: flags.actor ?? env.TRUTH_ACTOR ?? 'agent' };
    const result = await cmd[command](ctx, args);
    return { code: result.code, json, out: json ? `${pretty(result.data)}\n` : `${result.text}\n` };
  } catch (error) {
    if (error instanceof Usage) {
      return { code: 2, json, out: json ? `${pretty({ ok: false, usage: true, errors: [error.message] })}\n` : `${error.message}\n${USAGE}\n` };
    }
    return { code: 1, json, out: json ? `${pretty({ ok: false, errors: [error.message] })}\n` : `error: ${error.message}\n` };
  }
}
