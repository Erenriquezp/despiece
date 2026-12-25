// Quality tiers — docs/design/visual-and-render-design.md §5.3.
// Owner decision 2026-11-25 from side-by-side renders: GTAO at half resolution looks identical to full
// on High (-5 ms on the desktop reference), and the automatic downgrade from High keeps the High chain
// at CSS-pixel resolution ("balanced", ~29 ms there) before giving up TRAA and full shadows.
// Depth of field (photo mode) costs ~25 ms on an integrated GPU at 1080p, so only High has it.
const SETTINGS = {
  high: Object.freeze({ dprCap: 2, ao: 'half', aa: 'traa', shadowMapSize: 2048, dof: 'showroom' }),
  balanced: Object.freeze({ dprCap: 1, ao: 'half', aa: 'traa', shadowMapSize: 2048, dof: 'off' }),
  medium: Object.freeze({ dprCap: 1.5, ao: 'half', aa: 'smaa', shadowMapSize: 1024, dof: 'off' }),
  low: Object.freeze({ dprCap: 1, ao: 'off', aa: 'fxaa', shadowMapSize: 0, dof: 'off' }),
};

// p75 frame time (ms) above which a tier steps down once. Margins keep 30 Hz (33.3 ms) and
// 50 Hz (20 ms) displays, whose vsync-quantised frame times sit on the old 33/20 limits, from
// downgrading a tier that is keeping up.
export const DOWNGRADE_THRESHOLD_MS = Object.freeze({ high: 22, balanced: 36, medium: 36 });
const LOWER = { high: 'balanced', balanced: 'medium', medium: 'low' };

export function tierSettings(tier) {
  const settings = SETTINGS[tier];
  if (!settings) throw new RangeError(`Unknown quality tier: ${tier}`);
  return settings;
}

export function initialTier({ backend, coarsePointer, hardwareConcurrency }) {
  if (backend === 'webgpu') return coarsePointer ? 'medium' : 'high';
  return hardwareConcurrency !== undefined && hardwareConcurrency < 4 ? 'low' : 'medium';
}

export function effectivePixelRatio(devicePixelRatio, tier) {
  return Math.min(devicePixelRatio || 1, tierSettings(tier).dprCap);
}

export function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

// Decides once, after sampleSize frames, and reports a downgrade through onChange.
// stop() hands control to the user: a manual tier choice must never be overridden.
export function createTierController(initial, { sampleSize = 90, onChange = () => {} } = {}) {
  tierSettings(initial);
  const samples = [];
  let decided = false;
  const controller = {
    tier: initial,
    stop() {
      decided = true;
    },
    sample(frameMs) {
      if (decided) return controller.tier;
      samples.push(frameMs);
      if (samples.length < sampleSize) return controller.tier;
      decided = true;
      const threshold = DOWNGRADE_THRESHOLD_MS[controller.tier];
      if (threshold !== undefined && percentile(samples, 75) > threshold) {
        controller.tier = LOWER[controller.tier];
        onChange(controller.tier);
      }
      return controller.tier;
    },
  };
  return controller;
}
