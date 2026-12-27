import { CatmullRomCurve3, Vector3 } from 'three';
import { driveGeometry } from '@despiece/assembly-core';
import centers from './chain-centers.json' with { type: 'json' };

export function createLinkLoop() {
  const center = new Vector3();
  const points = centers.map(value => new Vector3(...value));
  for (const point of points) center.add(point);
  center.divideScalar(points.length);
  const angle = point => Math.atan2(point.y - center.y, point.x - center.x);
  points.sort((a, b) => angle(b) - angle(a));
  const curve = new CatmullRomCurve3(points, true, 'centripetal');
  curve.arcLengthDivisions = 1024;
  return { curve, count: points.length, length: curve.getLength() };
}

export function loopFraction(travel, index, count, length) {
  const fraction = travel / length + index / count;
  return fraction - Math.floor(fraction);
}

let pitch = 0;
/** Links that pass the pinion each second. @param {number} speed of the pinion, rad/s */
export function linksPerSecond(speed) {
  if (!pitch) {
    const { length, count } = createLinkLoop();
    pitch = length / count;
  }
  return (Math.abs(speed) * driveGeometry.pinion.radius) / pitch;
}
