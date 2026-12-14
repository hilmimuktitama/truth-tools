import { init } from 'z3-solver';

import { edgeOffset } from './data.js';

let contextPromise = null;

/** The official Z3 WASM build, initialised once per process. */
export async function z3() {
  if (!contextPromise) {
    contextPromise = init().then(({ Context, Z3 }) => {
      const ctx = new Context('lumen');
      const version = Z3.get_version
        ? `${Z3.get_version().major}.${Z3.get_version().minor}.${Z3.get_version().build_number}`
        : null;
      return { ctx, z3Version: version };
    });
  }
  return contextPromise;
}

function symbolName(prefix, id) {
  return `${prefix}_${id.replace(/[^A-Za-z0-9_]/g, '_')}`;
}

/**
 * Build one solver instance for a claim.
 *
 * Every assertion is tracked with a stable name. The tracked names are the
 * unsat core vocabulary: item durations, dependency edges, rule offsets,
 * starts and the claim itself.
 */
export async function buildModel(dataset, {
  phase = 'min',
  overrides = {},
  claim,
} = {}) {
  const { ctx } = await z3();
  const { Solver, Int } = ctx;
  const solver = new Solver();
  const facts = new Map();
  const vars = new Map();

  const add = (name, expr, fact) => {
    solver.addAndTrack(expr, name);
    facts.set(name, { name, ...fact });
  };

  /** The claim item and its transitive prerequisites: the items its answer needs. */
  const claimScope = new Set();
  const pendingScope = [claim.item];
  while (pendingScope.length > 0) {
    const id = pendingScope.pop();
    if (claimScope.has(id) || !dataset.byId.has(id)) continue;
    claimScope.add(id);
    const item = dataset.byId.get(id);
    if (item.status !== 'done') pendingScope.push(...item.deps);
  }

  // The model only covers the claim's scope. Items outside it are free
  // variables that cannot change the claim's end, so they carry no constraints
  // and no missing-data problem: a witness is the schedule of the scope.
  for (const item of dataset.items) {
    if (!claimScope.has(item.id)) continue;
    vars.set(item.id, {
      start: Int.const(symbolName('start', item.id)),
      end: Int.const(symbolName('end', item.id)),
    });
  }

  const durationOf = (item) => {
    const override = overrides.duration?.[item.id];
    const base = phase === 'min' ? item.estMin : item.estMax;
    const value = (phase === 'min' ? override?.min : override?.max) ?? base;
    if (value != null) return value;
    // This optional exact-duration model cannot certify missing estimates.
    throw new Error(`${item.id} has no ${phase} estimate for the exact-duration model`);
  };

  for (const item of dataset.items) {
    if (!claimScope.has(item.id)) continue;
    const { start, end } = vars.get(item.id);
    const duration = item.status === 'done' ? 0 : durationOf(item);

    if (item.status === 'done') {
      add(`done:${item.id}`, end.eq(0), { type: 'done', item: item.id });
    } else {
      add(`start:${item.id}`, start.ge(0), { type: 'floor', item: item.id });
    }

    add(`dur:${item.id}`, end.sub(start).eq(duration), {
      type: 'duration',
      item: item.id,
      days: duration,
      phase,
    });

    const blocked = overrides.blocked?.[item.id] ?? item.blockedDay;
    if (item.status !== 'done' && blocked != null) {
      add(`block:${item.id}`, start.ge(blocked), {
        type: 'blocked',
        item: item.id,
        day: blocked,
      });
    }

    // A done item finishes at day 0 whatever happened before it, so neither a
    // recorded dependency nor a rule on that edge may constrain it. Adding them
    // would make the model unsat and turn a finished item into a false
    // IMPOSSIBLE.
    if (item.status === 'done') continue;

    for (const dep of item.deps) {
      if (overrides.remove?.[item.id] === dep) continue;
      add(`dep:${item.id}<-${dep}`, start.ge(vars.get(dep).end), {
        type: 'dependency',
        target: item.id,
        source: dep,
      });

      const offset = edgeOffset(dataset, item.id, dep, overrides);
      if (offset.days > 0) {
        add(`rule:${offset.ruleId}:${item.id}<-${dep}`, start.ge(vars.get(dep).end.add(offset.days)), {
          type: 'rule',
          ruleId: offset.ruleId,
          target: item.id,
          source: dep,
          days: offset.days,
        });
      }
    }
  }

  const deadline = overrides.deadlines?.[claim.id] ?? claim.byDay;
  add(`claim:${claim.id}`, vars.get(claim.item).end.le(deadline), {
    type: 'claim',
    claimId: claim.id,
    item: claim.item,
    deadlineDay: deadline,
  });

  return { solver, vars, facts, phase, overrides, claim, deadline, scope: claimScope };
}

export async function solveModel(model) {
  const result = await model.solver.check();
  if (result !== 'sat') return { result };
  const z3Model = model.solver.model();
  const read = (expr) => Number(z3Model.eval(expr, true).value());
  return { result, z3Model, read };
}

/** Turn a satisfiable model into an explicit day-offset schedule of the claim's scope. */
export function extractSchedule(model, read) {
  const rows = [];
  for (const item of model.dataset.items) {
    if (!model.scope.has(item.id)) continue;
    const { start, end } = model.vars.get(item.id);
    const startDay = read(start);
    const endDay = read(end);
    rows.push({
      id: item.id,
      title: item.title,
      team: item.team,
      owner: item.owner,
      status: item.status,
      start: startDay,
      end: endDay,
      days: endDay - startDay,
    });
  }
  return rows;
}

/** Solve once and return {result, core, schedule}. */
export async function runModel(dataset, options) {
  const model = await buildModel(dataset, options);
  model.dataset = dataset;
  const solved = await solveModel(model);
  if (solved.result !== 'sat') {
    const core = solved.result === 'unsat'
      ? model.solver.unsatCore()
      : null;
    // Z3 quotes tracked names that contain punctuation: |dur:LUM-141|.
    const coreName = (ast) => {
      const raw = ast.toString();
      return raw.startsWith('|') && raw.endsWith('|') ? raw.slice(1, -1) : raw;
    };
    const coreFacts = core
      ? Array.from({ length: core.length() }, (_, index) => model.facts.get(coreName(core.get(index))))
          .filter(Boolean)
      : [];
    return { ...solved, model, coreFacts };
  }
  return {
    ...solved,
    model,
    schedule: extractSchedule(model, solved.read),
  };
}
