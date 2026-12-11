// How the drive bench turns its rotors (drive-reward.js), kept free of the DOM and the renderer so a
// test can turn the real bench parts. The shafts are parallel but tilted about 9.7° from the bench's
// Z, and the bench pipeline centres each part on its node: a rotor turns about the shafts' axis
// through its own origin. Turning about Z instead made the rear wheel wobble.
import { Quaternion, Vector3 } from 'three';
import { driveGeometry } from '@taller-moto/assembly-core';

const AXIS = new Vector3(driveGeometry.axis.x, driveGeometry.axis.y, driveGeometry.axis.z).normalize();
const turnBy = new Quaternion();

/**
 * Orient `object` at `angle` radians about the drive axis from its rest orientation.
 * @param {import('three').Object3D} object A direct child of the bench model.
 * @param {import('three').Quaternion} rest
 * @param {number} angle
 */
export function turnRotor(object, rest, angle) {
  object.quaternion.copy(rest).premultiply(turnBy.setFromAxisAngle(AXIS, angle));
}
