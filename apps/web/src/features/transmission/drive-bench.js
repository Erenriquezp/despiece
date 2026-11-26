import { viewerPalette } from '../../engine/viewer-palette.js';
import {
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { createLinkLoop, loopFraction } from './chain.js';
import { driveAngles, driveGeometry, outputRatio } from '@taller-moto/assembly-core';

export function setupDrive(model, parts, link, invalidate = () => {}) {
  if (!link?.isMesh) throw new Error('Falta el eslabón de la transmisión.');
  const panel = document.getElementById('drive');
  const button = document.getElementById('drive-run');
  const reverse = document.getElementById('drive-reverse');
  const stop = document.getElementById('drive-stop');
  const trace = document.getElementById('drive-trace');
  const speed = document.getElementById('drive-speed');
  const directionLabel = document.getElementById('drive-direction');
  const inputRpm = document.getElementById('drive-input');
  const outputRpm = document.getElementById('drive-output');
  const axis = new Vector3(0, 0, 1);
  const rotation = new Quaternion();
  const { curve, count, length } = createLinkLoop();
  const chain = parts.find(part => part.id === 'cadena').mesh;
  const linkMaterial = link.material.clone();
  linkMaterial.color.copy(chain.material.color);
  const links = new InstancedMesh(link.geometry, linkMaterial, count);
  links.instanceMatrix.setUsage(DynamicDrawUsage);
  links.frustumCulled = false;
  links.visible = false;
  model.add(links);
  const position = new Vector3();
  const tangent = new Vector3();
  const localForward = new Vector3(1, 0, 0);
  const unitScale = new Vector3(1, 1, 1);
  const linkMatrix = new Matrix4();
  const markers = new Group();
  markers.visible = false;
  const geometry = new SphereGeometry(0.0014, 10, 6);
  const material = new MeshBasicMaterial({ color: viewerPalette.guide });
  for (let i = 0; i < 9; i++) markers.add(new Mesh(geometry, material));
  model.add(markers);

  const wheel = makeRotor(model.getObjectByName('rueda_trasera'), 0.0181, -0.0004);
  const rim = makeRotor(model.getObjectByName('rin_trasero'), 0.0181, -0.0004);
  const pinion = makeRotor(parts[0].mesh, driveGeometry.pinion.x, driveGeometry.pinion.y, parts[0].target);
  const crown = makeRotor(parts[1].mesh, driveGeometry.crown.x, driveGeometry.crown.y, parts[1].target);
  const rotors = [pinion, crown, wheel, rim];
  let active = false;
  let running = false;
  let direction = 1;
  let turn = 0;
  let lastFrame = null;

  function makeRotor(mesh, x, y, restPosition = mesh.position) {
    return {
      mesh,
      center: new Vector3(x, y, 0),
      position: restPosition.clone(),
      quaternion: mesh.quaternion.clone(),
    };
  }

  function rotate(rotor, angle) {
    rotation.setFromAxisAngle(axis, angle);
    rotor.mesh.quaternion.copy(rotor.quaternion).premultiply(rotation);
    rotor.mesh.position.copy(rotor.position).sub(rotor.center).applyQuaternion(rotation).add(rotor.center);
  }

  function draw() {
    const angles = driveAngles(turn);
    rotate(pinion, angles.pinion);
    rotate(crown, angles.crown);
    rotate(wheel, angles.crown);
    rotate(rim, angles.crown);
    const travelled = turn * driveGeometry.pinion.radius;
    for (let index = 0; index < count; index++) {
      const fraction = loopFraction(travelled, index, count, length);
      curve.getPointAt(fraction, position);
      curve.getTangentAt(fraction, tangent);
      rotation.setFromUnitVectors(localForward, tangent);
      links.setMatrixAt(index, linkMatrix.compose(position, rotation, unitScale));
    }
    links.instanceMatrix.needsUpdate = true;
    markers.children.forEach((marker, index) => {
      curve.getPointAt(loopFraction(travelled, index, markers.children.length, length), marker.position);
      marker.position.z += 0.007;
    });
  }

  function readouts() {
    inputRpm.value = `${speed.valueAsNumber} rpm`;
    outputRpm.value = `${Math.round(speed.valueAsNumber * outputRatio)} rpm`;
  }

  button.addEventListener('click', () => {
    if (panel.hidden) return;
    if (!active) {
      for (const part of parts) part.mesh.position.copy(part.target);
      active = true;
      links.visible = true;
      chain.visible = false;
      markers.visible = trace.checked;
      stop.hidden = false;
      draw();
    }
    running = !running;
    lastFrame = null;
    button.textContent = running ? 'Pausar prueba' : 'Reanudar prueba';
    invalidate();
  });
  reverse.addEventListener('click', () => {
    direction *= -1;
    reverse.setAttribute('aria-pressed', String(direction < 0));
    directionLabel.textContent = direction > 0 ? 'Sentido directo' : 'Sentido inverso';
  });
  speed.addEventListener('input', readouts);
  trace.addEventListener('change', () => {
    markers.visible = active && trace.checked;
    invalidate();
  });
  stop.addEventListener('click', () => {
    reset();
    button.focus();
  });
  readouts();

  function reset() {
    active = false;
    running = false;
    turn = 0;
    lastFrame = null;
    markers.visible = false;
    links.visible = false;
    chain.visible = true;
    stop.hidden = true;
    button.textContent = 'Iniciar prueba';
    for (const rotor of rotors) {
      rotor.mesh.position.copy(rotor.position);
      rotor.mesh.quaternion.copy(rotor.quaternion);
    }
    invalidate();
  }

  return {
    get active() {
      return active;
    },
    get running() {
      return running;
    },
    show(complete) {
      panel.hidden = !complete;
    },
    update(time) {
      if (!running) return;
      if (lastFrame !== null) {
        const seconds = Math.min((time - lastFrame) / 1000, 0.05);
        turn += ((direction * speed.valueAsNumber) / 60) * 2 * Math.PI * seconds;
        draw();
      }
      lastFrame = time;
    },
    reset,
  };
}
