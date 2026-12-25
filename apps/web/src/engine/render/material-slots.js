// Physical material slots of the hyperreal scale model — docs/design/visual-and-render-design.md §4.2.
// surface: which tileable map gives the micro-relief (surface-textures.js). tile: size of one repeat in
// metres (the bike is ~0.34 m long). relief: strength of its normals. roughnessJitter: how far the
// broad smudges move the roughness either way.
// doubleSided: many reference shells are open and their faces point both ways.
const PLASTIC = { metalness: 0, surface: 'moulded', tile: 0.02, relief: 0.05, roughnessJitter: 0.1, doubleSided: true };
// aoStrength: metal shows nothing but its surroundings, so full occlusion would turn it black.
const METAL = {
  metalness: 1,
  surface: 'brushed',
  tile: 0.016,
  relief: 0.06,
  roughnessJitter: 0.12,
  aoStrength: 0.5,
};
const GLOSS = { clearcoat: 0.8, clearcoatRoughness: 0.08 };
const LAMP = {
  metalness: 0,
  surface: null,
  roughness: 0.18,
  roughnessJitter: 0,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
};

export const MATERIAL_SLOTS = Object.freeze({
  absRed: Object.freeze({ ...PLASTIC, ...GLOSS, color: '#B40811', roughness: 0.34, relief: 0.025 }),
  absWhite: Object.freeze({ ...PLASTIC, ...GLOSS, color: '#E9ECEF', roughness: 0.34, relief: 0.025 }),
  absBlue: Object.freeze({ ...PLASTIC, ...GLOSS, color: '#1238B4', roughness: 0.34, relief: 0.025 }),
  absLightGrey: Object.freeze({ ...PLASTIC, color: '#9AA0A7', roughness: 0.4, aoStrength: 0.7 }),
  absDarkGrey: Object.freeze({ ...PLASTIC, color: '#42474E', roughness: 0.42, aoStrength: 0.55 }),
  absBlack: Object.freeze({ ...PLASTIC, color: '#1E2125', roughness: 0.36, aoStrength: 0.5 }),
  rubber: Object.freeze({
    metalness: 0,
    surface: 'moulded',
    tile: 0.012,
    relief: 0.14,
    roughnessJitter: 0.12,
    color: '#202124',
    roughness: 0.74,
    sheen: 0.35,
    aoStrength: 0.6,
  }),
  leather: Object.freeze({
    metalness: 0,
    surface: 'leather',
    tile: 0.018,
    relief: 0.55,
    roughnessJitter: 0.1,
    color: '#1B1B1E',
    roughness: 0.62,
    sheen: 0.12,
  }),
  steel: Object.freeze({ ...METAL, color: '#C3C8CE', roughness: 0.26, anisotropy: 0.3 }),
  aluminium: Object.freeze({ ...METAL, color: '#B4B9BF', roughness: 0.38, relief: 0.08, roughnessJitter: 0.06 }),
  gold: Object.freeze({ ...METAL, color: '#D9981E', roughness: 0.28, relief: 0.03 }),
  bronze: Object.freeze({ ...METAL, color: '#8F7A66', roughness: 0.36 }),
  chain: Object.freeze({ ...METAL, color: '#C9A354', roughness: 0.34 }),
  glass: Object.freeze({
    metalness: 0,
    surface: null,
    roughnessJitter: 0,
    color: '#DCE6EE',
    roughness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    // Opacity facing the viewer and at grazing angles.
    opacity: Object.freeze([0.12, 0.7]),
  }),
  lampWhite: Object.freeze({ ...LAMP, color: '#EAF2FF', emissive: '#CFE2FF', emissiveIntensity: 2.6 }),
  lampAmber: Object.freeze({ ...LAMP, color: '#FF8A12', emissive: '#FF7A00', emissiveIntensity: 0.35 }),
  lampRed: Object.freeze({ ...LAMP, color: '#C8101A', emissive: '#FF1420', emissiveIntensity: 0.9 }),
});

// Source material names come from the reference export, e.g. "Referencia | rojo". The benches name
// their materials the same way, including the finishes only the modelled parts use.
const SOURCE_TO_SLOT = Object.freeze({
  rojo: 'absRed',
  'gris claro': 'absLightGrey',
  'gris medio': 'absDarkGrey',
  azul: 'absBlue',
  grafito: 'absBlack',
  'goma negra': 'rubber',
  metal: 'steel',
  'negro resorte': 'chain',
  blanco: 'absWhite',
  oro: 'gold',
  aluminio: 'aluminium',
  bronce: 'bronze',
  cuero: 'leather',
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
