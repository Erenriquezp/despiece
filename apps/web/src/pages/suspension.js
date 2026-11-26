import { viewerPalette } from '../engine/viewer-palette.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createModelLoader } from '../engine/model-loader.js';
import modelUrl from '../../assets/runtime/suspension.glb?url';
import { moveCamera } from '../engine/camera.js';
import { renderOnDemand } from '../engine/render-on-demand.js';
import { compressionMatrix, springFrame } from '../features/suspension/spring-motion.js';
import {
  hasSpring,
  installSpring,
  loadSuspension,
  saveSuspension,
  springCount,
  springs,
  suspensionComplete,
  markCompleted,
  rememberLevel,
} from '@taller-moto/assembly-core';
import { browserStorage } from '../storage.js';

const ui = Object.fromEntries(
  [
    'scene',
    'reset',
    'camera',
    'count',
    'progress',
    'step-title',
    'description',
    'status',
    'install',
    'spring-choices',
    'anchor-choices',
    'compression',
    'compression-amount',
    'compression-value',
    'compression-side',
    'compression-cycle',
    'compression-release',
    'return-workshop',
    'evaluation-link',
  ].map(id => [id, document.getElementById(id)]),
);

try {
  const { scene } = await createModelLoader().loadAsync(modelUrl);
  start(scene);
  rememberLevel(browserStorage, 'suspension');
} catch (error) {
  console.error(error);
  ui['step-title'].textContent = 'No se pudo abrir el visor';
  ui.description.textContent = 'Recarga la página con WebGL habilitado para volver a intentarlo.';
}

function start(model) {
  const scale = 18;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(viewerPalette.background);
  model.scale.setScalar(scale);
  scene.add(model, new THREE.HemisphereLight(viewerPalette.sky, viewerPalette.ground, 2.2));
  const key = new THREE.DirectionalLight(viewerPalette.key, 3);
  key.position.set(-2, 4, 4);
  scene.add(key);
  const grid = new THREE.GridHelper(12, 48, viewerPalette.gridMajor, viewerPalette.gridMinor);
  grid.position.y = -0.72;
  scene.add(grid);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Visor de la suspensión delantera');
  canvas.setAttribute('aria-describedby', 'view-keyboard');
  ui.scene.append(canvas);
  const camera = new THREE.PerspectiveCamera(37, 1, 0.02, 25);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.enablePan = false;
  orbit.minDistance = 0.7;
  orbit.maxDistance = 8;
  orbit.maxPolarAngle = Math.PI * 0.55;

  const amount = ui['compression-amount'];
  const sideSelect = ui['compression-side'];
  const cycle = ui['compression-cycle'];
  const matrix = new THREE.Matrix4();
  const ghostMaterial = new THREE.MeshBasicMaterial({
    color: viewerPalette.guide,
    opacity: 0.24,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  let mounted = loadSuspension(browserStorage);
  let selected = -1;
  let cycling = false;
  let startTime = null;
  let pointerStart = null;

  function action(text, parent, run) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', run);
    parent.append(button);
    return button;
  }

  const parts = springs.map((part, index) => {
    const mesh = model.getObjectByName(part.id);
    const support = model.getObjectByName(part.support);
    if (!mesh?.isMesh || !support?.isMesh) throw new Error(`Falta el resorte o la pata ${part.label}`);
    mesh.material = mesh.material.clone();
    support.material = support.material.clone();
    mesh.updateMatrix();
    const rest = mesh.matrix.clone();
    const frame = springFrame(mesh.geometry);
    mesh.matrixAutoUpdate = false;
    const ghost = new THREE.Mesh(mesh.geometry, ghostMaterial);
    ghost.matrixAutoUpdate = false;
    ghost.matrix.copy(rest);
    model.add(ghost);
    const pick = action(part.label, ui['spring-choices'], () => select(index));
    const fit = action(part.label, ui['anchor-choices'], () => place(index));
    return { ...part, mesh, support, rest, frame, ghost, pick, fit };
  });
  const targets = parts.flatMap(part => [part.mesh, part.support]);
  const ray = new THREE.Raycaster();
  const invalidate = renderOnDemand(orbit, time => {
    if (cycling) {
      startTime ??= time;
      const fraction = Math.min(1, (time - startTime) / 2600);
      viewCompression(Math.round(25 * Math.sin(fraction * Math.PI)));
      if (fraction === 1) setCycle(false);
    }
    renderer.render(scene, camera);
    return cycling;
  });

  function setCycle(active) {
    cycling = active;
    startTime = null;
    cycle.setAttribute('aria-pressed', String(cycling));
    cycle.textContent = cycling ? 'Pausar ciclo' : 'Reproducir ciclo';
    invalidate();
  }

  function viewCompression(value) {
    amount.value = String(value);
    ui['compression-value'].value = `${value} %`;
    const side = sideSelect.value;
    parts.forEach((part, i) => {
      const fraction = side === 'both' || Number(side) === i ? value / 100 : 0;
      part.mesh.matrix.copy(part.rest).multiply(compressionMatrix(part.frame, fraction, matrix));
      part.mesh.matrixWorldNeedsUpdate = true;
    });
    if (!cycling) invalidate();
  }

  function update(message = '') {
    const complete = mounted === suspensionComplete;
    const count = springCount(mounted);
    ui.count.textContent = `${count} / ${parts.length}`;
    ui.progress.value = count;
    ui['step-title'].textContent = complete ? 'Suspensión montada' : 'Instala los resortes';
    ui.description.textContent = complete
      ? 'El banco de compresión está listo.'
      : 'Selecciona un resorte y colócalo en su pata. Puedes empezar por cualquier lado.';
    ui.install.hidden = complete;
    ui.compression.hidden = !complete;
    ui['return-workshop'].hidden = !complete;
    ui['evaluation-link'].hidden = !complete;
    ui.status.textContent = message;
    parts.forEach((part, i) => {
      const installed = hasSpring(mounted, i);
      const active = selected === i;
      part.mesh.matrix.copy(part.rest);
      if (!installed) part.mesh.matrix.setPosition(new THREE.Vector3(...part.offset).multiplyScalar(1 / scale));
      part.mesh.matrixWorldNeedsUpdate = true;
      part.ghost.visible = active && !installed;
      part.mesh.material.emissive.setHex(active ? viewerPalette.selection : 0);
      part.mesh.material.emissiveIntensity = 0.22;
      part.pick.disabled = installed;
      part.pick.setAttribute('aria-pressed', String(active));
      part.fit.disabled = installed || selected < 0;
    });
    invalidate();
  }

  function select(side) {
    if (hasSpring(mounted, side)) return;
    selected = side;
    update(`Resorte ${parts[side].label.toLowerCase()} seleccionado.`);
  }

  function place(anchor) {
    if (selected < 0 || hasSpring(mounted, anchor)) return;
    const next = installSpring(mounted, selected, anchor);
    if (next === mounted) {
      update('El resorte seleccionado corresponde a la otra pata.');
      return;
    }
    mounted = next;
    selected = -1;
    saveSuspension(browserStorage, mounted);
    if (mounted === suspensionComplete) {
      markCompleted(browserStorage, ':suspension');
      update('Los dos resortes están instalados.');
      amount.focus();
    } else {
      update('Resorte instalado.');
      parts.find(part => !part.pick.disabled)?.pick.focus();
    }
  }

  function resize() {
    const { clientWidth, clientHeight } = ui.scene;
    camera.aspect = clientWidth / Math.max(1, clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
    invalidate();
  }
  function center() {
    orbit.target.set(0, 0.04, 0);
    const scaleForView = Math.min(1.8, Math.max(1, 1.12 / camera.aspect));
    camera.position.copy(orbit.target).addScaledVector(new THREE.Vector3(-1.35, 0.77, 3.06), scaleForView);
    orbit.update();
  }

  ui.reset.addEventListener('click', () => {
    mounted = 0;
    selected = -1;
    setCycle(false);
    amount.value = '0';
    ui['compression-value'].value = '0 %';
    saveSuspension(browserStorage, mounted);
    center();
    update('Nivel reiniciado.');
  });
  ui.camera.addEventListener('click', center);
  amount.addEventListener('input', () => {
    setCycle(false);
    viewCompression(amount.valueAsNumber);
  });
  sideSelect.addEventListener('change', () => viewCompression(amount.valueAsNumber));
  cycle.addEventListener('click', () => setCycle(!cycling));
  ui['compression-release'].addEventListener('click', () => {
    setCycle(false);
    viewCompression(0);
  });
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
    if (distance > 5 || mounted === suspensionComplete) return;
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      (2 * (event.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (event.clientY - rect.top)) / rect.height,
    );
    scene.updateMatrixWorld(true);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(targets, false)[0]?.object;
    if (!hit) return;
    const spring = parts.findIndex(part => part.mesh === hit);
    if (spring >= 0) select(spring);
    else place(parts.findIndex(part => part.support === hit));
  });
  new ResizeObserver(resize).observe(ui.scene);
  resize();
  center();
  if (mounted === suspensionComplete) markCompleted(browserStorage, ':suspension');
  update(mounted ? 'Partida recuperada.' : '');
  ui.camera.disabled = false;
  ui.reset.disabled = false;
}
