// One sanitiser for every string that comes from extension code. It imports nothing.
export const CAPS = { title: 80, question: 200, how_it_decides: 500, headline: 200, error: 300, evidence: 120, id: 120, short: 80 };

/** Replace control characters and line/paragraph separators with a space, collapse whitespace, cap the length. */
export function clean(value, max = CAPS.evidence) {
  const text = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max) : text;
}

/** Clean, then escape markdown and HTML specials for report.md. */
export function md(value, max = CAPS.evidence) {
  return clean(value, max)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/([\\`*_[\]#|~])/g, '\\$1');
}

/** Keys of a manifest that hold plain text, with their length caps. */
export const MANIFEST_TEXT_CAPS = { id: 60, title: CAPS.title, question: CAPS.question, how_it_decides: CAPS.how_it_decides, emits: 40, config_key: 120, added_by: 20 };

/** Clean every text field of a manifest that came from extension code. Returns the clean copy and the keys that had to change. */
export function sanitizeManifest(raw) {
  const manifest = { ...raw };
  const changed = [];
  for (const [key, cap] of Object.entries(MANIFEST_TEXT_CAPS)) {
    if (typeof raw[key] !== 'string') continue;
    manifest[key] = clean(raw[key], cap);
    if (manifest[key] !== raw[key]) changed.push(key);
  }
  for (const key of ['reads', 'tests']) {
    if (!Array.isArray(raw[key])) continue;
    manifest[key] = raw[key].slice(0, 10).map(v => (typeof v === 'string' ? clean(v, 120) : v));
    if (JSON.stringify(manifest[key]) !== JSON.stringify(raw[key])) changed.push(key);
  }
  return { manifest, changed };
}
