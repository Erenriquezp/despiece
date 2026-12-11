export const driveGeometry = {
  pinion: { x: -0.0453, y: 0.0095, radius: 0.0087 },
  crown: { x: 0.0157, y: -0.0072, radius: 0.0125 },
  // The shafts are parallel but tilted about 9.7° from the bench's Z: the mean symmetry axis of the
  // pinion, crown, rim and tyre in bench space (within 0.2° of each).
  axis: { x: 0, y: -0.1689, z: 0.9856 },
};

export const outputRatio = driveGeometry.pinion.radius / driveGeometry.crown.radius;

/** @param {number} turn */
export function driveAngles(turn) {
  return { pinion: -turn, crown: -turn * outputRatio };
}
