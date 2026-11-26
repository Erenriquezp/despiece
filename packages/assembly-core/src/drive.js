export const driveGeometry = {
  pinion: { x: -0.0453, y: 0.0095, radius: 0.0087 },
  crown: { x: 0.0157, y: -0.0072, radius: 0.0125 },
};

export const outputRatio = driveGeometry.pinion.radius / driveGeometry.crown.radius;

/** @param {number} turn */
export function driveAngles(turn) {
  return { pinion: -turn, crown: -turn * outputRatio };
}
