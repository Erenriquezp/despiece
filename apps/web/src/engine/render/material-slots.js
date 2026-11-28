// Physical material slots for the "premium scale model" look — docs/design/visual-and-render-design.md §4.2.
// noiseScale: frequency of the procedural micro-surface per model unit (metres; the bike is ~0.34 m long,
// so 300 gives ~3 mm features). Tuned in the look-dev spike.
const PLASTIC = { metalness: 0, roughnessJitter: 0.04, noiseScale: 300 };
const METAL = { roughnessJitter: 0.03, noiseScale: 400 };

export const MATERIAL_SLOTS = Object.freeze({
  absRed: Object.freeze({ ...PLASTIC, color: '#B5121B', roughness: 0.28, clearcoat: 0.35, clearcoatRoughness: 0.15 }),
  absLightGrey: Object.freeze({ ...PLASTIC, color: '#A7AEB5', roughness: 0.42 }),
  // Tuned in the look-dev spike: the spec's #3D4349 made the 'gris medio' frame read as black.
  absDarkGrey: Object.freeze({ ...PLASTIC, color: '#6E747C', roughness: 0.45 }),
  absBlue: Object.freeze({ ...PLASTIC, color: '#1F3F8F', roughness: 0.38 }),
  // Owner reviews: 2026-11-25 (variant C) lifted near-black #1A1C1F to graphite #2E3339 so rims,
  // swingarm and tyres stop merging; 2026-11-27 (variant D, on the 353-part hero) found dark parts
  // still too dark with little separation between details, so the dark slots are lifted again and
  // keep only a quarter of the baked vertex AO (aoStrength), which had crushed their small pieces.
  absBlack: Object.freeze({ ...PLASTIC, color: '#565E67', roughness: 0.34, aoStrength: 0.25 }),
  rubber: Object.freeze({
    metalness: 0,
    roughnessJitter: 0.06,
    noiseScale: 300,
    color: '#222428',
    roughness: 0.86,
    sheen: 0.35,
    aoStrength: 0.25,
  }),
  steel: Object.freeze({ ...METAL, color: '#8C939B', metalness: 1, roughness: 0.32, anisotropy: 0.3 }),
  chain: Object.freeze({ ...METAL, color: '#51575E', metalness: 0.9, roughness: 0.45, aoStrength: 0.25 }),
});

// Source material names come from the reference export, e.g. "Referencia | rojo".
const SOURCE_TO_SLOT = Object.freeze({
  rojo: 'absRed',
  'gris claro': 'absLightGrey',
  'gris medio': 'absDarkGrey',
  azul: 'absBlue',
  grafito: 'absBlack',
  'goma negra': 'rubber',
  metal: 'steel',
  'negro resorte': 'chain',
});

const FALLBACK_SLOT = 'absLightGrey';
const warned = new Set();

export function slotForSourceMaterial(name, warn = console.warn) {
  const key = String(name ?? '')
    .split('| ')
    .pop()
    .trim()
    .toLowerCase();
  const slot = SOURCE_TO_SLOT[key];
  if (slot) return slot;
  if (!warned.has(name)) {
    warned.add(name);
    warn(`Unknown source material "${name}", using ${FALLBACK_SLOT}`);
  }
  return FALLBACK_SLOT;
}
