// Builds report.pipeline: the nodes and edges that show how each result was
// produced, with real numbers from this run.
import { certificateKinds, trustFor } from './kinds.js';
import { CAPS, clean } from './text.js';
import { extensionParams } from '../config.js';

// What a manifest `reads` entry means. check:validate rejects unknown entries.
export const READ_SOURCES = {
  'tracker export (CSV)': 'source.tracker_csv',
  'status report claims': 'source.status_report',
  'team rules': 'rules',
};

const RULE_TITLES = { freeze_before: 'Code freeze', handoff_buffer: 'Handoff buffer' };

function classify(findings) {
  const counts = { findings: findings.length, contradictions: 0, below_threshold: 0, check_failed: 0 };
  for (const f of findings) {
    if (f.status === 'check_failed' || (f.status !== 'unknown' && !f.checker?.accepted)) counts.check_failed++;
    else if (f.status === 'below_threshold') counts.below_threshold++;
    else if (f.status === 'checked' && f.kind !== 'no_contradiction_found') counts.contradictions++;
  }
  return counts;
}

export function checkConfig(dataset, entry) {
  const { manifest } = entry;
  try {
    if (entry.added_by === 'core') {
      return { key: manifest.config_key, enabled: dataset.config.checks[manifest.config_key.split('.').pop()] === true, params: null, params_schema: null };
    }
    const setting = dataset.config.checks.extensions?.[entry.id];
    return {
      key: `checks.extensions.${entry.id}`, enabled: setting?.enabled === true,
      params: setting?.params ?? extensionParams(entry.id, manifest, {}), params_schema: manifest.params ?? null,
    };
  } catch (error) {
    return { key: `checks.extensions.${entry.id}`, enabled: false, params: null, params_schema: null, error: error.message };
  }
}

/** `outcomes` maps check id -> { status, error, findings, signals } produced by the engine. */
export function buildPipeline({ dataset, registry, outcomes, findings, rules, raw }) {
  const nodes = [];
  const edges = [];
  const { items, claims } = dataset;
  const tracker = dataset.inputs.find(i => i.path.endsWith('lumen-export.csv'))?.path ?? 'data/lumen-export.csv';
  const claimsPath = dataset.inputs.find(i => i.path.endsWith('claims.json'))?.path ?? 'data/claims.json';

  nodes.push({
    id: 'source.tracker_csv', type: 'source', title: 'Tracker export',
    plain_english: `${items.length} items read from ${tracker}`,
    defined_in: 'src/data.js', status: 'ok', stats: { items: items.length },
  }, {
    id: 'source.status_report', type: 'source', title: 'Status report claims',
    plain_english: `${claims.length} claims transcribed from the status report, read from ${claimsPath}`,
    defined_in: 'src/data.js', status: 'ok', stats: { claims: claims.length },
  });

  for (const rule of rules) {
    const using = findings.filter(f => f.certificate?.steps?.some(s => s.kind === 'rule' && s.rule === rule.id)).length;
    nodes.push({
      id: `rule.${rule.id}`, type: 'rule', title: `${rule.id} · ${RULE_TITLES[rule.template] ?? rule.template}`,
      plain_english: rule.plain_english,
      config: { key: `rules[${rule.id}]`, params: rule.params }, status: 'ok',
      stats: { affected_edges: rule.affected_edges.length, findings_using: using },
    });
  }

  const accepted = findings.filter(f => f.checker?.accepted).length;
  const rejected = findings.filter(f => f.status === 'check_failed').length;

  for (const entry of registry) {
    const nodeMark = nodes.length;
    const edgeMark = edges.length;
    try {
    const { manifest } = entry;
    const outcome = outcomes.get(entry.id);
    const config = entry.manifest ? checkConfig(dataset, entry) : null;
    if (!manifest) {
      nodes.push({
        id: `check.${entry.id}`, type: 'check', title: entry.id, question: '', how_it_decides: '', reads: [],
        emits: 'signal', trust: 'signal', added_by: entry.added_by,
        config: { key: `checks.extensions.${entry.id}`, enabled: false, params: null, params_schema: null },
        defined_in: entry.file, tests: [], status: 'failed', error: clean(entry.loadError, CAPS.error),
        stats: { findings: 0, contradictions: 0, below_threshold: 0, check_failed: 0, signals: 0 },
      });
      continue;
    }
    const mine = findings.filter(f => f.check_id === entry.id);
    nodes.push({
      id: `check.${entry.id}`, type: 'check', title: manifest.title, question: manifest.question,
      how_it_decides: manifest.how_it_decides, reads: manifest.reads, emits: manifest.emits,
      trust: trustFor(manifest.emits), added_by: entry.added_by, config, defined_in: entry.file,
      tests: manifest.tests, status: config.error ? 'failed' : !config.enabled ? 'disabled' : outcome?.status ?? 'ok', error: outcome?.error ?? (config.error ? clean(config.error, CAPS.error) : null),
      stats: { ...classify(mine), signals: outcome?.signals?.length ?? 0 },
    });
    for (const read of manifest.reads) {
      const source = READ_SOURCES[read];
      if (source === 'rules') for (const rule of rules) edges.push({ from: `rule.${rule.id}`, to: `check.${entry.id}` });
      else if (source) edges.push({ from: source, to: `check.${entry.id}` });
    }
    if (certificateKinds[manifest.emits]) {
      edges.push({ from: `check.${entry.id}`, to: `cert.${manifest.emits}` });
    }
    } catch (error) {
      // One malformed entry must not stop the report: show it as a failed node.
      nodes.length = nodeMark;
      edges.length = edgeMark;
      nodes.push({
        id: `check.${entry.id}`, type: 'check', title: clean(entry.id, CAPS.title), question: '', how_it_decides: '', reads: [],
        emits: 'signal', trust: 'signal', added_by: entry.added_by,
        config: { key: `checks.extensions.${clean(entry.id, 60)}`, enabled: false, params: null, params_schema: null },
        defined_in: entry.file, tests: [], status: 'failed', error: clean(`the check description could not be read: ${error.message}`, CAPS.error),
        stats: { findings: 0, contradictions: 0, below_threshold: 0, check_failed: 0, signals: 0 },
      });
    }
  }

  for (const kind of Object.values(certificateKinds)) {
    nodes.push({
      id: `cert.${kind.id}`, type: 'certificate_kind', title: kind.title, plain_english: kind.plain_english,
      verified_by: kind.verified_by, lean: kind.lean, core: kind.core,
    });
    edges.push({ from: `cert.${kind.id}`, to: kind.verified_by });
  }
  nodes.push({
    id: 'verifier.independent_checker', type: 'verifier', title: 'Independent checker',
    plain_english: 'Re-reads the raw files with its own parser and re-checks every step.',
    defined_in: 'src/checker.js', status: raw.error ? 'failed' : 'ok', stats: { accepted, rejected },
  });
  return { nodes, edges };
}
