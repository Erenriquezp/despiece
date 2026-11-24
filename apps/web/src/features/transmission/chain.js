import { CatmullRomCurve3, Vector3 } from 'three';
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
