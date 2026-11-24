export const springs = [
  { id: 'resorte_izquierdo', support: 'pata_izquierda', label: 'Izquierdo', offset: [-.65, .18, .22] },
  { id: 'resorte_derecho', support: 'pata_derecha', label: 'Derecho', offset: [.72, .26, .28] },
];

const key = 'taller-moto:suspension:montaje:v1';
export const suspensionComplete = (1 << springs.length) - 1;
export const validSuspension = value => Number.isInteger(value) && value >= 0 && value <= suspensionComplete;
export const hasSpring = (mount, side) => Boolean(mount & (1 << side));
export const springCount = mount => springs.filter((_, side) => hasSpring(mount, side)).length;

export function installSpring(mount, selected, anchor) {
  return selected === anchor && springs[anchor] ? mount | (1 << anchor) : mount;
}

export function loadSuspension() {
  try {
    const value = Number(localStorage.getItem(key));
    if (validSuspension(value)) return value;
  } catch {
    // Storage is optional.
  }
  return 0;
}

export function saveSuspension(mount) {
  try {
    localStorage.setItem(key, String(mount));
  } catch {
    // Keep playing in memory when storage is unavailable.
  }
}
