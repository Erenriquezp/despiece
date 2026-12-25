/** @typedef {import('./storage-port.js').StoragePort} StoragePort */
export const springs = [
  { id: 'resorte_izquierdo', support: 'pata_izquierda', label: 'Resorte izquierdo', offset: [-0.65, 0.18, 0.22] },
  { id: 'resorte_derecho', support: 'pata_derecha', label: 'Resorte derecho', offset: [0.72, 0.26, 0.28] },
];

const key = 'taller-moto:suspension:montaje:v1';
export const suspensionComplete = (1 << springs.length) - 1;
/** @type {(value: unknown) => value is number} */
export const validSuspension = value =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= suspensionComplete;
/** @type {(mount: number, side: number) => boolean} */
export const hasSpring = (mount, side) => Boolean(mount & (1 << side));
/** @type {(mount: number) => number} */
export const springCount = mount => springs.filter((_, side) => hasSpring(mount, side)).length;

/**
 * @param {number} mount
 * @param {number | null} selected
 * @param {number} anchor
 */
export function installSpring(mount, selected, anchor) {
  return selected === anchor && springs[anchor] ? mount | (1 << anchor) : mount;
}

/** @param {StoragePort} storage */
export function loadSuspension(storage) {
  try {
    const value = Number(storage.getItem(key));
    if (validSuspension(value)) return value;
  } catch {
    // Storage is optional.
  }
  return 0;
}

/**
 * @param {StoragePort} storage
 * @param {number} mount
 */
export function saveSuspension(storage, mount) {
  try {
    storage.setItem(key, String(mount));
  } catch {
    // Keep playing in memory when storage is unavailable.
  }
}
