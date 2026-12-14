// The check registry: core finders are listed here, extension finders are
// loaded from src/checks/extensions/*.js by extension-loader.js.
import { extensionChecks } from './extension-loader.js';
import * as deadlineClaims from './deadline-claims.js';
import * as crossTeam from './cross-team.js';
import * as trackerDates from './tracker-dates.js';

const core = [
  [deadlineClaims, 'src/checks/deadline-claims.js'],
  [crossTeam, 'src/checks/cross-team.js'],
  [trackerDates, 'src/checks/tracker-dates.js'],
].map(([mod, file]) => ({
  id: mod.manifest.id, manifest: mod.manifest, run: mod.run, added_by: 'core', file, loadError: null,
}));

export const registry = [...core, ...extensionChecks];
export { certificateKinds, KNOWN_EMITS, trustFor } from './kinds.js';
