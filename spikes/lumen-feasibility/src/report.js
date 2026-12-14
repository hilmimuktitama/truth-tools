import { isBound, summarize } from './engine.js';
import { CAPS, md } from './checks/text.js';

const cell = value => String(value).replaceAll('|', '\\|').replace(/\s+/g, ' ');
const source = f => f.subject.source === 'tracker' ? 'Tracker' : 'Status report';

function optionLine({ text, kind, effect }) {
  const date = kind === 'move_date' || kind === 'remove_dependency' ? '' : ` — new earliest: ${effect.new_earliest}`;
  const result = effect.meets_commitment ? 'meets the original commitment' : 'misses the original commitment';
  return `- ${text}${date} (${result}).`;
}

const TRUST_TEXT = {
  core_verified: 'Re-checked by independent checker',
  extension_verified: 'Checked by an extension verifier (not core-reviewed)',
  signal: 'Signal: worth a look, not a proof',
};

function pipelineLines(pipeline) {
  const lines = ['', '## How this was checked', ''];
  const nodes = pipeline.nodes;
  const verifier = nodes.find(n => n.type === 'verifier');
  for (const n of nodes.filter(n => n.type === 'source')) lines.push(`- **${md(n.title)}.** ${md(n.plain_english, 200)}.`);
  for (const n of nodes.filter(n => n.type === 'rule')) lines.push(`- **Rule ${md(n.title)}.** ${md(n.plain_english, 300)} It shapes ${n.stats.findings_using} reported chains.`);
  for (const n of nodes.filter(n => n.type === 'check')) {
    const added = n.added_by === 'core' ? 'core check' : 'added check';
    const title = md(n.title, CAPS.title);
    if (n.status !== 'ok') {
      lines.push(`- **${title}** (${added}) — ${n.status === 'disabled' ? 'switched off in the configuration' : `failed to run: ${md(n.error, CAPS.error)}`}. No results from this check.`);
      continue;
    }
    const st = n.stats;
    const result = n.emits === 'signal'
      ? `${st.signals} ${st.signals === 1 ? 'signal' : 'signals'}`
      : `${st.findings} results: ${st.contradictions} contradictions, ${st.below_threshold} below threshold, ${st.check_failed} could not be verified`;
    lines.push(`- **${title}** (${added}; ${TRUST_TEXT[n.trust] ?? TRUST_TEXT.signal}) — ${md(n.question, 200)} ${md(n.how_it_decides, 500)} Result: ${result}. Switch: \`${n.config.key.replace(/[^A-Za-z0-9_.\[\]-]/g, '')}\`.`);
  }
  for (const n of nodes.filter(n => n.type === 'certificate_kind')) {
    lines.push(`- **Proof type: ${md(n.title)}.** ${md(n.plain_english, 200)} Lean proof status: ${md(n.lean)}.`);
  }
  if (verifier) {
    lines.push(`- **${md(verifier.title)}.** ${md(verifier.plain_english, 200)} Accepted ${verifier.stats.accepted}, rejected ${verifier.stats.rejected}.`);
  }
  return lines;
}

function changeLines(changes) {
  if (!changes?.previous_run) return [];
  const lines = ['', '## What changed since the last run', ''];
  const none = !changes.config.length && !changes.inputs.length && !changes.verdicts.length;
  if (none) return [...lines, 'Nothing changed.'];
  for (const c of changes.config) {
    const value = v => md(JSON.stringify(v), 80);
    lines.push(`- Config \`${md(c.path ?? 'unknown', 120)}\`: ${value(c.before)} to ${value(c.after)} · ${c.reason ? md(c.reason, 200) : '**no reason given**'} (${md(c.actor, 40)}, ${md(c.source, 20)}).`);
  }
  for (const i of changes.inputs) lines.push(`- Input ${md(i.file, 120)} changed.`);
  for (const v of changes.verdicts) lines.push(`- ${md(v.finding_id, 120)}: ${v.before} to ${v.after}.`);
  return lines;
}

function signalLines(signals) {
  const lines = ['', '## Signals (not proofs)', ''];
  if (!signals.length) return [...lines, 'No signals raised. Signals are hints that are worth a look. They never count as contradictions.'];
  lines.push('These hints are worth a look. They are not proofs and are not counted as contradictions.', '');
  for (const sig of signals) {
    const where = sig.evidence.map(e => `${md(e.source)} ${md(e.locator)}`).join('; ');
    lines.push(`- **${md(sig.severity, 10)}** · ${md(sig.headline, CAPS.headline)} (${md(sig.check_id, 60)}; evidence: ${where}).`);
  }
  return lines;
}

export function renderMarkdown(report) {
  const { meta, coverage, rules, findings } = report;
  const { labels } = meta;
  const summary = summarize(findings);
  const working = meta.calendar.mode === 'working_days';
  const days = n => `${n} ${n === 1 ? 'day' : 'days'}`;
  const lines = [
    '# Which committed dates cannot all be true?', '',
    `As of **${meta.today}**, ${findings.filter(isBound).length} commitments cover ${summary.items_checked} of ${coverage.items} items. `
      + 'The tracker and status report count separately when both commit to a date.', '',
    `**${summary.contradictions} checked contradictions** · `
      + (summary.below_threshold ? `${summary.below_threshold} below threshold (${meta.checks.min_miss_days} days) · ` : '')
      + `${summary.no_contradiction_found} with no contradiction found · `
      + `${summary.unknown} unknown · ${summary.check_failed} unverified`, '',
    `Durations and gaps use ${working ? 'working' : 'calendar'} days. The earliest dates are lower bounds. `
      + 'Staffing limits and additional delays could push delivery later.', '',
    '| Source | Work item | Committed date | Result | Earliest allowed |',
    '| --- | --- | --- | --- | --- |',
  ];
  const groups = new Map();
  const gaps = [];
  for (const f of findings) {
    const { subject: s } = f;
    const checked = (f.status === 'checked' || f.status === 'below_threshold') && f.checker.accepted;
    const headline = checked || f.status === 'unknown' ? f.headline : `${labels.check_failed} — not reported as a finding`;
    const who = s.consumer ? ` for ${s.consumer_team || s.consumer}` : '';
    lines.push(`| ${source(f)} | ${cell(s.item + ' · ' + s.title + who)} | ${s.committed_date ?? '—'} | ${cell(headline)} | ${checked ? f.earliest_possible ?? '—' : '—'} |`);
    if (f.status === 'unknown') gaps.push(f);
    if (!checked || f.kind === 'no_contradiction_found') continue;
    const key = JSON.stringify([s.item, s.committed_date, s.consumer, f.chain]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(f);
  }
  for (const group of groups.values()) {
    const [f] = group;
    const { subject: s, attribution: a, options } = f;
    lines.push('', `## ${s.item} · ${s.title}`, '',
      `${group.map(source).join(' and ')} · ${s.team} · due **${s.committed_date}**`, '');
    if (s.consumer) lines.push(`${s.consumer_team} needs this delivery for ${s.consumer} by ${s.committed_date}.`, '');
    lines.push(`**${f.headline}.** The chain reaches **${f.earliest_possible}**.`, '');
    for (const step of f.chain) {
      lines.push(`${step.step}. **${step.date}** · ${step.item} (${step.title}) — ${step.detail}.`);
    }
    lines.push('', `Time from today includes ${days(a.hard_fact_days)} of waiting, ${days(a.rule_days)} of team rules and ${days(a.estimate_days)} of estimated work.`, '');
    for (const gap of f.unknowns) lines.push(`- ${gap.item} · ${gap.why_needed}`);
    if (options.decide_now.length) {
      lines.push('**Decide now**', '', 'Each change lowers the minimum enough to clear this conflict on its own. Delivery remains uncertain.', '');
      lines.push(...options.decide_now.map(optionLine));
      lines.push('');
    }
    lines.push('**Replan**', '');
    lines.push(...options.replan.map(optionLine));
  }
  if (gaps.length) {
    lines.push('', '## Missing information', '');
    for (const f of gaps) {
      for (const gap of f.unknowns) lines.push(`- ${f.id} · ${gap.item} — ${gap.why_needed}`);
    }
  }
  lines.push('', '## Rules used', '');
  for (const rule of rules) lines.push(`- **${rule.id}** · ${rule.plain_english} Applies to ${rule.affected_edges.length} dependencies.`);
  if (!rules.length) lines.push('No team rules configured.');
  if (groups.size) lines.push('', 'The independent checker verified each reported contradiction against the export, configuration and claim dates.');
  lines.push(...changeLines(report.changes), ...pipelineLines(report.pipeline ?? { nodes: [] }), ...signalLines(report.signals ?? []));
  return lines.join('\n') + '\n';
}
