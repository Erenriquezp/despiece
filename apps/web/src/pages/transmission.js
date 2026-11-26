import { viewerPalette } from '../engine/viewer-palette.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createModelLoader } from '../engine/model-loader.js';
import modelUrl from '../../assets/runtime/transmision.glb?url';
import linkUrl from '../../assets/runtime/eslabon.glb?url';
import { moveCamera } from '../engine/camera.js';
import { renderOnDemand } from '../engine/render-on-demand.js';
import {
  isCompleted,
  markCompleted,
  readRecord,
  beatsRecord,
  saveRecord,
  checkPlacement,
  transmissionSteps as steps,
  restoreStep,
  storeStep,
  restoreChallenge,
  preferredChallenge,
  storeChallenge,
  rememberMode,
  rememberLevel,
} from '@taller-moto/assembly-core';
import { setupDrive } from '../features/transmission/drive-bench.js';
import { setupDiagnosis } from '../features/transmission/diagnosis.js';
import { browserStorage } from '../storage.js';

const ui = Object.fromEntries(
  [
    'scene',
    'camera',
    'reset',
    'mode',
    'hint',
    'score',
    'record',
    'progress',
    'count',
    'step-title',
    'description',
    'steps',
    'choices',
    'advance',
    'status',
  ].map(id => [id, document.getElementById(id)]),
);
const recordSuffix = ':transmision';
const doneMarker = document.getElementById('transmission-done');
doneMarker.hidden = !isCompleted(browserStorage, ':transmision');

try {
  const loader = createModelLoader();
  const [transmission, link] = await Promise.all([loader.loadAsync(modelUrl), loader.loadAsync(linkUrl)]);
  start(transmission.scene, link.scene.getObjectByName('eslabon'));
  rememberLevel(browserStorage, 'transmision');
} catch (error) {
  console.error(error);
  ui['step-title'].textContent = 'No se pudo abrir el visor';
  ui.description.textContent = 'Recarga la página con WebGL habilitado para volver a intentarlo.';
}

function start(model, link) {
  const scale = 12;
  const parts = steps.map((data, index) => {
    const mesh = model.getObjectByName(data.id);
    if (!mesh?.isMesh || mesh.parent !== model) throw new Error(`Falta la pieza ${data.id}`);
    mesh.material = mesh.material.clone();
    const target = mesh.position.clone();
    const loose = target.clone().addScaledVector(new THREE.Vector3(...data.offset), 1 / scale);
    const row = document.createElement('li');
    const marker = document.createElement('span');
    row.append(marker, data.title);
    ui.steps.append(row);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = data.name;
    button.addEventListener('click', () => select(index));
    ui.choices.append(button);
    return { ...data, mesh, target, loose, row, marker, button };
  });
  let challenge = preferredChallenge(browserStorage);
  let { step, attempts, assists, hint } = challenge
    ? restoreChallenge(browserStorage)
    : { step: restoreStep(browserStorage), attempts: 0, assists: 0, hint: false };
  let record = readRecord(browserStorage, recordSuffix);
  if (step === steps.length) showCompletion();
  let selected = null;
  let pointerStart = null;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Visor de la transmisión');
  canvas.setAttribute('aria-describedby', 'view-keyboard');
  ui.scene.append(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(viewerPalette.background);
  model.scale.setScalar(scale);
  scene.add(model, new THREE.HemisphereLight(viewerPalette.sky, viewerPalette.ground, 2.2));
  const key = new THREE.DirectionalLight(viewerPalette.key, 3);
  key.position.set(-2, 4, 4);
  scene.add(key);
  const grid = new THREE.GridHelper(20, 80, viewerPalette.gridMajor, viewerPalette.gridMinor);
  grid.position.y = -0.67;
  scene.add(grid);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 30);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.enablePan = false;
  orbit.minDistance = 0.65;
  orbit.maxDistance = 9;
  orbit.maxPolarAngle = Math.PI * 0.53;
  const ray = new THREE.Raycaster();
  const ghostMaterial = new THREE.MeshBasicMaterial({
    color: viewerPalette.guide,
    transparent: true,
    opacity: 0.27,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const guide = new THREE.Group();
  model.add(guide);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const drive = setupDrive(model, parts, link, () => invalidate());
  const invalidate = renderOnDemand(orbit, time => {
    let moving = drive.running;
    if (drive.active) {
      drive.update(time);
    } else {
      for (let i = 0; i < step; i++) {
        const { mesh, target } = parts[i];
        if (reducedMotion.matches || mesh.position.distanceToSquared(target) < 1e-9) mesh.position.copy(target);
        else {
          mesh.position.lerp(target, 0.2);
          moving = true;
        }
      }
    }
    renderer.render(scene, camera);
    return moving;
  });
  const diagnosisStart = document.getElementById('diagnosis-start');
  const inspectRepair = document.getElementById('diagnosis-inspect');
  const drivePanel = document.getElementById('drive');
  const diagnosisPanel = diagnosisStart.parentElement;
  let diagnosing = false;
  const diagnosis = setupDiagnosis({
    onMissing(id) {
      drive.reset();
      drive.show(false);
      restorePose();
      for (const part of parts) part.mesh.visible = part.id !== id;
      inspectRepair.textContent = 'Probar reparación';
      invalidate();
    },
    onRepair() {
      for (const part of parts) part.mesh.visible = true;
      invalidate();
    },
    onExit() {
      closeDiagnosis();
      update('Volviste al montaje terminado.');
      diagnosisStart.focus();
    },
  });

  function closeDiagnosis() {
    if (!diagnosing) return;
    diagnosing = false;
    drive.reset();
    for (const part of parts) part.mesh.visible = true;
    diagnosis.close();
    diagnosisPanel.classList.remove('diagnosis-active');
  }

  function resize() {
    const { clientWidth, clientHeight } = ui.scene;
    camera.aspect = clientWidth / Math.max(1, clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
    invalidate();
  }

  function center() {
    orbit.target.set(-0.28, 0.36, 0.12);
    camera.position
      .copy(orbit.target)
      .addScaledVector(new THREE.Vector3(0.72, 1.42, 3.65), Math.min(1.95, Math.max(1, 1.15 / camera.aspect)));
    orbit.update();
  }

  function update(message = '') {
    const current = parts[step];
    const reveal = !challenge || hint;
    ui.progress.value = step;
    ui.count.textContent = `${step} / ${parts.length}`;
    ui['step-title'].textContent = current
      ? reveal
        ? current.title
        : 'Elige la siguiente pieza'
      : 'Transmisión instalada';
    ui.description.textContent = current
      ? reveal
        ? current.detail
        : 'Selecciona la pieza que corresponde a este paso.'
      : 'La cadena une el piñón con la corona de la rueda trasera.';
    ui.advance.disabled = Boolean(current) && selected === null;
    ui.advance.textContent = current ? 'Colocar pieza' : 'Volver a jugar';
    ui.choices.hidden = !current;
    diagnosisStart.hidden = Boolean(current);
    document.getElementById('next-suspension').hidden = Boolean(current);
    ui.hint.hidden = !challenge || !current;
    ui.hint.disabled = hint;
    ui.hint.textContent = hint ? 'Guía visible' : 'Mostrar guía';
    ui.score.hidden = !challenge;
    ui.score.textContent = `Intentos: ${attempts} · Ayudas: ${assists}`;
    ui.record.hidden = !challenge || !record;
    ui.record.textContent = record ? `Mejor reto · ${record.attempts} intentos · ${record.assists} ayudas` : '';
    drive.show(!current);
    ui.status.textContent = message;
    guide.clear();
    parts.forEach((part, index) => {
      const placed = index < step;
      part.marker.textContent = placed ? '✓' : String(index + 1).padStart(2, '0');
      part.row.lastChild.textContent = placed || !challenge || (index === step && hint) ? part.title : 'Por descubrir';
      part.row.classList.toggle('done', placed);
      if (index === step) part.row.setAttribute('aria-current', 'step');
      else part.row.removeAttribute('aria-current');
      part.button.disabled = placed;
      part.button.setAttribute('aria-pressed', String(index === selected));
      part.mesh.material.emissive.setHex(index === selected ? viewerPalette.selection : 0);
      part.mesh.material.emissiveIntensity = 0.24;
    });
    if (current && reveal) {
      const ghost = new THREE.Mesh(current.mesh.geometry, ghostMaterial);
      ghost.position.copy(current.target);
      ghost.quaternion.copy(current.mesh.quaternion);
      ghost.scale.copy(current.mesh.scale);
      guide.add(ghost);
    }
    invalidate();
  }

  function select(index) {
    if (index < step) return;
    selected = index;
    update(`${parts[index].name} seleccionado.`);
  }

  function showCompletion() {
    markCompleted(browserStorage, ':transmision');
    doneMarker.hidden = false;
  }

  function persist() {
    if (!challenge) {
      storeStep(browserStorage, step);
      return;
    }
    storeChallenge(browserStorage, { step, attempts, assists, hint });
  }

  function restorePose() {
    parts.forEach((part, index) => part.mesh.position.copy(index < step ? part.target : part.loose));
    const choices = challenge ? [...parts].sort((a, b) => a.name.localeCompare(b.name, 'es')) : parts;
    ui.choices.append(...choices.map(part => part.button));
  }

  function reset() {
    closeDiagnosis();
    drive.reset();
    step = 0;
    selected = null;
    attempts = 0;
    assists = 0;
    hint = false;
    restorePose();
    persist();
    center();
    update('Nivel reiniciado.');
  }

  ui.advance.addEventListener('click', () => {
    if (step === parts.length) {
      reset();
      return;
    }
    if (selected === null) return;
    attempts++;
    const next = checkPlacement(step, parts[selected].id);
    if (next === step) {
      persist();
      update(
        challenge
          ? 'Esa pieza corresponde a otro paso.'
          : 'Esa pieza corresponde a otro paso. Elige la que indica el panel.',
      );
      return;
    }
    step = next;
    selected = null;
    hint = false;
    persist();
    if (step === parts.length) showCompletion();
    let message = step === parts.length ? 'Montaje completo.' : 'Pieza colocada.';
    if (challenge && step === parts.length && beatsRecord({ attempts, assists }, record)) {
      record = { attempts, assists };
      saveRecord(browserStorage, record, recordSuffix);
      message = '¡Nuevo récord personal!';
    }
    update(message);
    if (step < parts.length) [...ui.choices.children].find(button => !button.disabled)?.focus();
  });
  ui.hint.addEventListener('click', () => {
    if (!challenge || hint || step === parts.length) return;
    hint = true;
    assists++;
    persist();
    update('Guía del paso actual disponible.');
  });
  ui.mode.addEventListener('change', () => {
    closeDiagnosis();
    drive.reset();
    challenge = ui.mode.value === 'challenge';
    rememberMode(browserStorage, ui.mode.value);
    const saved = challenge
      ? restoreChallenge(browserStorage)
      : { step: restoreStep(browserStorage), attempts: 0, assists: 0, hint: false };
    ({ step, attempts, assists, hint } = saved);
    selected = null;
    restorePose();
    center();
    update(challenge ? 'Modo Reto.' : 'Modo Guiado.');
  });
  ui.reset.addEventListener('click', reset);
  diagnosisStart.addEventListener('click', () => {
    if (step !== parts.length || diagnosing) return;
    diagnosing = true;
    diagnosisPanel.classList.add('diagnosis-active');
    diagnosis.start();
  });
  inspectRepair.addEventListener('click', () => {
    if (!diagnosing || inspectRepair.hidden) return;
    const show = drivePanel.hidden;
    if (!show) drive.reset();
    drive.show(show);
    inspectRepair.textContent = show ? 'Cerrar banco de prueba' : 'Probar reparación';
    if (show) document.getElementById('drive-run').focus();
  });
  ui.camera.addEventListener('click', center);
  canvas.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Home') center();
    else if (!moveCamera(camera, orbit, event.key)) return;
    event.preventDefault();
  });
  canvas.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) pointerStart = event;
  });
  canvas.addEventListener('pointercancel', () => {
    pointerStart = null;
  });
  canvas.addEventListener('pointerup', event => {
    if (pointerStart?.pointerId !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - pointerStart.clientX, event.clientY - pointerStart.clientY);
    pointerStart = null;
    if (distance > 5 || step === parts.length) return;
    const box = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
    );
    ray.setFromCamera(pointer, camera);
    scene.updateMatrixWorld(true);
    const hit = ray.intersectObjects(
      model.children.filter(child => child.isMesh),
      false,
    )[0];
    const index = parts.findIndex(part => part.mesh === hit?.object);
    if (index !== -1) select(index);
  });

  new ResizeObserver(resize).observe(ui.scene);
  resize();
  center();
  restorePose();
  ui.mode.value = challenge ? 'challenge' : 'guided';
  ui.mode.disabled = false;
  ui.reset.disabled = false;
  ui.camera.disabled = false;
  update(step > 0 && step < parts.length ? 'Partida recuperada.' : '');
}
