import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createHash } from 'node:crypto';
import { applies, compileConfig } from './config.js';
import { dayOffset, parseCalendarDate } from './dates.js';

const SPIKE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export const DATA_DIR = join(SPIKE_ROOT, 'data');

/** Minimal RFC-4180-style CSV parser (handles quoted fields and escaped quotes). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const source = text.replace(/\r\n/g, '\n');

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
}

// Missing values remain distinguishable from explicit zero-duration milestones.
function parseEstimate(text) {
  return /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : null;
}

function safeDayOffset(value, today, calendar, boundary) {
  try {
    return dayOffset(value, today, calendar, boundary);
  } catch {
    return null;
  }
}

export function loadDataset({ dataDir = DATA_DIR, configPath = join(dataDir, '..', 'truth.config.json') } = {}) {
  const inputs = [];
  function read(path) {
    const bytes = readFileSync(path);
    inputs.push({
      path: relative(dirname(configPath), path),
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
    return bytes.toString('utf8');
  }
  const config = compileConfig(JSON.parse(read(configPath)));
  const { rules, calendar } = config;
  const claimsFile = JSON.parse(read(join(dataDir, 'claims.json')));
  const today = claimsFile.today;
  parseCalendarDate(today);

  const table = parseCsv(read(join(dataDir, 'lumen-export.csv')));
  const header = table[0].map((cell) => cell.trim());
  const required = [
    'id', 'title', 'team', 'owner', 'status',
    'est_min_days', 'est_max_days', 'depends_on',
    'blocked_until_earliest', 'planned_end',
  ];
  for (const column of required) {
    if (!header.includes(column)) throw new Error(`lumen-export.csv is missing column ${column}`);
  }

  const items = [];
  const seen = new Set();
  for (const cells of table.slice(1)) {
    const record = Object.fromEntries(header.map((column, index) => [column, (cells[index] ?? '').trim()]));
    const id = record.id;
    if (!id) throw new Error('lumen-export.csv contains a row without an id');
    if (seen.has(id)) throw new Error(`duplicate work item id ${id}`);
    seen.add(id);

    const status = record.status;
    if (!['done', 'in progress', 'blocked', 'not started'].includes(status)) {
      throw new Error(`${id} has unknown status ${JSON.stringify(status)}`);
    }
    const deps = record.depends_on
      ? record.depends_on.split(';').map((value) => value.trim()).filter(Boolean)
      : [];

    const item = {
      id,
      title: record.title,
      team: record.team,
      owner: record.owner,
      status,
      estMin: parseEstimate(record.est_min_days),
      estMax: parseEstimate(record.est_max_days),
      deps,
      blockedUntil: record.blocked_until_earliest || null,
      plannedEnd: record.planned_end || null,
    };
    if (item.estMin != null && item.estMax != null && item.estMin > item.estMax) {
      throw new Error(`${id} has est_min_days (${item.estMin}) > est_max_days (${item.estMax})`);
    }
    item.blockedDay = item.blockedUntil ? safeDayOffset(item.blockedUntil, today, calendar, 'block') : null;
    item.plannedEndDay = item.plannedEnd ? safeDayOffset(item.plannedEnd, today, calendar) : null;
    item.type = record.type || (item.estMin === 0 && item.estMax === 0 ? 'milestone' : 'task');
    item.isMilestone = item.type === 'milestone';
    items.push(item);
  }

  const byId = new Map(items.map((item) => [item.id, item]));
  for (const item of items) {
    for (const dep of item.deps) {
      if (!byId.has(dep)) throw new Error(`${item.id} depends on unknown item ${dep}`);
      if (dep === item.id) throw new Error(`${item.id} depends on itself`);
    }
  }

  const claimIds = new Set();
  const claims = claimsFile.claims.map(claim => {
    if (!claim.id || claimIds.has(claim.id) || claim.id.startsWith('tracker:')) {
      throw new Error(`invalid or duplicate claim id ${claim.id}`);
    }
    claimIds.add(claim.id);
    if (!['finish_by', 'needed_by'].includes(claim.kind)) throw new Error(`unknown claim kind ${claim.kind}`);
    return { ...claim, byDay: safeDayOffset(claim.by, today, calendar) };
  });

  return { today, dataDir, configPath, inputs, config, calendar, rules, items, byId, claims };
}

// Simultaneous minimum gaps overlap. The largest active one sets the bound.
export function edgeOffset(dataset, targetId, sourceId, overrides = {}) {
  const target = dataset.byId.get(targetId);
  if (!target || !dataset.byId.has(sourceId)) throw new Error('unknown dependency endpoint');
  let offset = { days: 0, ruleId: null };
  for (const rule of dataset.rules) {
    const days = overrides.ruleDays?.[rule.id] ?? rule.params.days;
    if (applies(rule, target) && days > offset.days) offset = { days, ruleId: rule.id };
  }
  return offset;
}
