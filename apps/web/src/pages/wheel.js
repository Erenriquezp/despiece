import { viewerPalette } from '../engine/viewer-palette.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createModelLoader } from '../engine/model-loader.js';
import modelUrl from '../../assets/runtime/rueda_delantera.glb?url';
import {
  explodedOffsets,
  partNames,
  partFunctions,
  stages as assemblyStages,
  removalStages,
  partOffset,
  wheelParts,
  snapThreshold,
  readRecord,
  beatsRecord,
  saveRecord,
  isCompleted,
  loadProgress,
  markCompleted,
  saveProgress,
  rememberLevel,
} from '@taller-moto/assembly-core';
import { framePart, moveCamera, overviewMinDistance, setCameraView } from '../engine/camera.js';
import { setupQuiz } from '../features/wheel/quiz.js';
import { browserStorage } from '../storage.js';
import { renderOnDemand } from '../engine/render-on-demand.js';

const removal = new URLSearchParams(location.search).get('nivel') === 'desmontaje';
const stages = removal ? removalStages : assemblyStages;
const storageSuffix = removal ? ':desmontaje' : '';
const levelLinks = new Map([
  ['', document.getElementById('assembly-link')],
  [':desmontaje', document.getElementById('removal-link')],
]);
levelLinks.get(storageSuffix).setAttribute('aria-current', 'page');
const completedLevels = new Set();
for (const [suffix, link] of levelLinks) {
  if (isCompleted(browserStorage, suffix) || readRecord(browserStorage, suffix)) {
    completedLevels.add(suffix);
    markCompleted(browserStorage, suffix);
    link.querySelector('.level-done').hidden = false;
  }
}
const continueLink = document.getElementById('continue');
if (removal) {
  continueLink.href = './transmision.html';
  continueLink.textContent = 'Continuar a transmisión →';
}
document.getElementById('transmission-done').hidden = !isCompleted(browserStorage, ':transmision');
if (removal) {
  document.getElementById('operation').textContent = 'DESMONTAJE';
  document.getElementById('level-caption').textContent = 'NIVEL 02 · TREN DELANTERO';
  document.getElementById('level-title').textContent = 'Desmontar rueda';
  document.title = 'Taller Moto · Desmontar rueda';
}

const ui = Object.fromEntries(
  [
    'scene',
    'reset',
    'camera',
    'reference',
    'view-name',
    'part-name',
    'mode',
    'score',
    'record',
    'count',
    'progress',
    'stage',
    'step-title',
    'description',
    'steps',
    'hint',
    'advance',
    'undo',
    'spin',
    'status',
  ].map(id => [id, document.getElementById(id)]),
);
const catalog = document.getElementById('catalog');
const catalogPart = document.getElementById('catalog-part');
const partFunction = document.getElementById('part-function');
const isolatePart = document.getElementById('isolate-part');
const frameButton = document.getElementById('frame-part');
const explode = document.getElementById('explode');
const explodedAmount = document.getElementById('exploded-amount');
const quizStart = document.getElementById('quiz-start');
for (const [id, name] of Object.entries(partNames)) {
  catalogPart.add(new Option(name, id));
}

const rows = stages.map(({ title }, index) => {
  const row = document.createElement('li');
  const number = document.createElement('span');
  number.textContent = String(index + 1).padStart(2, '0');
  row.append(number, title);
  ui.steps.append(row);
  return row;
});

try {
  const gltf = await createModelLoader().loadAsync(modelUrl);
  start(gltf.scene);
  rememberLevel(browserStorage, removal ? 'desmontaje' : 'montaje');
} catch (error) {
  console.error(error);
  ui['step-title'].textContent = 'El visor no pudo iniciar';
  ui.description.textContent = 'Recarga la página con WebGL habilitado para abrir el banco 3D.';
}

function start(model) {
  const objects = new Map();
  const origins = new Map();
  for (const id of [...wheelParts, 'horquilla', 'seguro']) {
    const mesh = model.getObjectByName(id);
    if (!mesh?.isMesh || mesh.parent !== model) throw new Error(`Nodo GLB inválido: ${id}`);
    objects.set(id, mesh);
    origins.set(id, mesh.position.clone());
    mesh.material = mesh.material.clone();
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(viewerPalette.background);
  model.scale.setScalar(10);
  scene.add(model);
  const grid = new THREE.GridHelper(20, 80, viewerPalette.gridMajor, viewerPalette.gridMinor);
  grid.position.y = -0.59;
  scene.add(grid, new THREE.HemisphereLight(viewerPalette.sky, viewerPalette.ground, 2.2));
  const key = new THREE.DirectionalLight(viewerPalette.key, 3);
  key.position.set(-2, 4, 4);
  scene.add(key);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'Visor de la rueda delantera');
  canvas.setAttribute('aria-describedby', 'view-keyboard');
  canvas.tabIndex = 0;
  ui.scene.append(canvas);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.03, 30);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.enablePan = false;
  orbit.minDistance = overviewMinDistance;
  orbit.maxDistance = 9;
  orbit.maxPolarAngle = Math.PI * 0.53;
  const invalidate = renderOnDemand(orbit, draw);

  const guide = new THREE.Group();
  scene.add(guide);
  const guideMaterial = new THREE.MeshBasicMaterial({
    color: viewerPalette.guide,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lineMaterial = new THREE.LineDashedMaterial({
    color: viewerPalette.guide,
    dashSize: 0.045,
    gapSize: 0.035,
    depthTest: false,
  });

  const saved = loadProgress(browserStorage, storageSuffix);
  let step = saved?.step ?? 0;
  let amount = saved?.amount ?? 0;
  let hints = saved?.hints ?? true;
  let challenge = saved?.challenge ?? false;
  let preview = false;
  let spinning = false;
  let lastSpinFrame = null;
  let attempts = saved?.attempts ?? 0;
  let assisted = saved?.assisted ?? 0;
  let record = readRecord(browserStorage, storageSuffix);
  let drag = null;
  let selection = null;
  let hoverPosition = null;
  const ray = new THREE.Raycaster();
  const meshes = [...objects.values()];
  const spinningParts = ['neumatico', 'rin'].map(id => {
    const mesh = objects.get(id);
    return { mesh, rest: mesh.quaternion.clone() };
  });
  const wheelAxis = new THREE.Vector3(0, 0, 1);
  const explodedVectors = new Map(
    Object.entries(explodedOffsets).map(([id, offset]) => [id, new THREE.Vector3(...offset)]),
  );
  let quizView = null;
  let quizPart = null;
  const panel = quizStart.parentElement;
  const quiz = setupQuiz({
    functions: partFunctions,
    onPart(id) {
      quizPart = id;
      place();
      if (id) framePart(camera, orbit, objects.get(id));
      else centerCamera();
    },
    onExit() {
      closeQuiz();
      quizStart.focus();
    },
  });

  function closeQuiz() {
    if (!quizView) return;
    camera.position.copy(quizView.position);
    orbit.target.copy(quizView.target);
    orbit.minDistance = quizView.minDistance;
    orbit.update();
    quizView = null;
    quizPart = null;
    quiz.close();
    panel.classList.remove('quiz-active');
    place();
    updateUi();
  }

  function canInspect() {
    return preview || (!removal && step === stages.length);
  }

  function updateSpinButton() {
    ui.spin.hidden = !canInspect();
    ui.spin.disabled = catalog.open && explode.valueAsNumber > 0;
    ui.spin.textContent = spinning ? 'Pausar giro' : 'Probar giro';
    ui.spin.setAttribute('aria-pressed', String(spinning));
  }

  function resetSpin() {
    spinning = false;
    lastSpinFrame = null;
    for (const { mesh, rest } of spinningParts) mesh.quaternion.copy(rest);
  }

  function centerCamera() {
    setCameraView(camera, orbit);
  }

  canvas.addEventListener('keydown', event => {
    if (drag || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Home') centerCamera();
    else if (!moveCamera(camera, orbit, event.key)) return;
    event.preventDefault();
  });

  const resize = () => {
    const { clientWidth, clientHeight } = ui.scene;
    camera.aspect = clientWidth / Math.max(1, clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
    invalidate();
  };
  new ResizeObserver(resize).observe(ui.scene);
  resize();
  centerCamera();

  function activeIds(index = step) {
    const id = stages[index]?.id;
    return id === 'rueda' ? wheelParts : id ? [id] : [];
  }

  function pose(id, progress) {
    const assemblyProgress = removal ? stages.length - progress : progress;
    const offset = new THREE.Vector3(...partOffset(id, assemblyProgress));
    return origins.get(id).clone().addScaledVector(offset, 0.1);
  }

  function place() {
    const inspected = canInspect() && catalog.open ? catalogPart.value : '';
    const spread = canInspect() && catalog.open ? explode.valueAsNumber / 100 : 0;
    const isolated = inspected && isolatePart.checked;
    for (const [id, mesh] of objects) {
      mesh.visible = quizView ? !quizPart || id === quizPart : !isolated || id === inspected;
      mesh.position.copy(preview || quizView ? origins.get(id) : pose(id, step + amount));
      if (spread && !quizView) mesh.position.addScaledVector(explodedVectors.get(id), spread / 10);
      const catalogHighlight = id === inspected;
      const active = !quizView && (catalogHighlight || (!preview && (!challenge || hints) && activeIds().includes(id)));
      mesh.material.emissive.setHex(active ? viewerPalette.selection : 0x000000);
      mesh.material.emissiveIntensity = active ? 0.23 : 0;
    }
    invalidate();
  }

  function rebuildGuide() {
    for (const child of [...guide.children]) {
      guide.remove(child);
      if (child.isLine) child.geometry.dispose();
    }
    if (!stages[step]) return;
    const offset = new THREE.Vector3(...stages[step].offset);
    const ids = activeIds();
    for (const id of ids) {
      const mesh = objects.get(id);
      const ghost = new THREE.Mesh(mesh.geometry, guideMaterial);
      ghost.position.copy(pose(id, step + 1));
      ghost.position.multiplyScalar(10);
      ghost.quaternion.copy(mesh.quaternion);
      ghost.scale.copy(mesh.scale).multiplyScalar(10);
      guide.add(ghost);
    }
    const target = guide.children[0].position;
    const geometry = new THREE.BufferGeometry().setFromPoints([target.clone().add(offset), target]);
    const line = new THREE.Line(geometry, lineMaterial);
    line.computeLineDistances();
    guide.add(line);
  }

  function updateUi(message = '') {
    namePart();
    quizStart.hidden = !canInspect();
    updateSpinButton();
    catalog.hidden = !canInspect();
    if (catalog.hidden) {
      catalog.open = false;
      catalogPart.value = '';
      explode.value = '0';
      explodedAmount.value = '0 %';
      partFunction.textContent = '';
      isolatePart.checked = false;
      isolatePart.disabled = true;
      frameButton.disabled = true;
    }
    saveProgress(
      browserStorage,
      { step, amount: drag?.initial ?? amount, hints, challenge, attempts, assisted },
      storageSuffix,
    );
    const current = stages[step];
    continueLink.hidden = Boolean(current);
    ui.progress.value = step;
    ui.count.textContent = `${step} / ${stages.length}`;
    ui.stage.textContent = current
      ? `PASO ${String(step + 1).padStart(2, '0')}`
      : removal
        ? 'DESMONTAJE COMPLETO'
        : 'MONTAJE COMPLETO';
    const reveal = !challenge || hints;
    ui['step-title'].textContent = current
      ? reveal
        ? current.title
        : 'Elige la siguiente pieza'
      : removal
        ? 'Rueda desmontada'
        : 'Rueda instalada';
    ui.description.textContent = current
      ? reveal
        ? current.detail
        : removal
          ? 'Identifica qué pieza sigue y sepárala del conjunto.'
          : 'Identifica qué pieza sigue y arrástrala hasta su encaje.'
      : 'Gira el conjunto para revisar el resultado o vuelve a jugar.';
    ui.score.hidden = !challenge;
    ui.score.textContent = `Intentos: ${attempts} · Ayudas: ${assisted}`;
    ui.record.hidden = !challenge || !record;
    ui.record.textContent = record ? `Mejor reto · ${record.attempts} intentos · ${record.assists} ayudas` : '';
    ui.status.textContent = message;
    ui.hint.hidden = !current;
    ui.hint.disabled = preview;
    ui.hint.textContent = hints ? 'Ocultar guía' : 'Mostrar guía';
    ui.hint.setAttribute('aria-pressed', String(hints));
    ui.advance.disabled = preview;
    ui.reference.disabled = !current;
    ui.reference.setAttribute('aria-pressed', String(preview));
    ui.reference.textContent = preview ? 'Volver al nivel' : 'Ver montaje';
    ui['view-name'].textContent = preview ? 'PIEZAS MONTADAS' : 'VISTA 3D';
    ui.advance.textContent = current ? (removal ? 'Separar pieza' : 'Acercar pieza') : 'Volver a jugar';
    ui.undo.hidden = step === 0 || !current;
    ui.undo.disabled = preview;
    rows.forEach((row, index) => {
      row.classList.toggle('done', index < step);
      row.firstChild.textContent = index < step ? '✓' : String(index + 1).padStart(2, '0');
      const showTitle = !challenge || index < step || (index === step && hints);
      row.lastChild.textContent = showTitle ? stages[index].title : 'Por descubrir';
      if (index === step) row.setAttribute('aria-current', 'step');
      else row.removeAttribute('aria-current');
    });
  }

  function setStep(next, message) {
    step = next;
    amount = 0;
    if (challenge) hints = false;
    guide.visible = hints;
    place();
    rebuildGuide();
    updateUi(message);
  }

  function settle() {
    attempts++;
    if (amount >= snapThreshold) {
      const next = step + 1;
      let message = removal ? 'Pieza retirada.' : 'Encaje correcto.';
      if (next === stages.length && !completedLevels.has(storageSuffix)) {
        completedLevels.add(storageSuffix);
        markCompleted(browserStorage, storageSuffix);
        levelLinks.get(storageSuffix).querySelector('.level-done').hidden = false;
      }
      if (challenge && next === stages.length) {
        const result = { attempts, assists: assisted };
        if (beatsRecord(result, record)) {
          record = result;
          saveRecord(browserStorage, record, storageSuffix);
          message = '¡Nuevo récord personal!';
        } else {
          message = 'Reto completado.';
        }
      }
      setStep(next, message);
    } else {
      amount = 0;
      place();
      updateUi(
        removal ? 'Aleja más la pieza antes de soltarla.' : 'Acerca más la pieza al encaje y vuelve a soltarla.',
      );
    }
  }

  function pointer(event) {
    const bounds = canvas.getBoundingClientRect();
    return new THREE.Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      1 - ((event.clientY - bounds.top) / bounds.height) * 2,
    );
  }

  function pick(position) {
    scene.updateMatrixWorld(true);
    ray.setFromCamera(position, camera);
    return ray.intersectObjects(
      meshes.filter(mesh => mesh.visible),
      false,
    )[0];
  }

  function namePart(mesh) {
    const label = ui['part-name'];
    label.hidden = !mesh || challenge || Boolean(quizView);
    label.textContent = label.hidden ? '' : partNames[mesh.name];
  }

  canvas.addEventListener(
    'pointerdown',
    event => {
      if (preview || drag || !event.isPrimary || event.button !== 0 || !stages[step]) return;
      const position = pointer(event);
      const hit = pick(position);
      namePart(hit?.object);
      if (!hit) return;
      if (!activeIds().includes(hit.object.name)) {
        selection = { id: event.pointerId, step, x: event.clientX, y: event.clientY };
        return;
      }
      const endpoint = hit.point.clone().addScaledVector(new THREE.Vector3(...stages[step].offset), -(1 - amount));
      const delta = endpoint.project(camera).sub(hit.point.clone().project(camera));
      const direction = new THREE.Vector2(delta.x, delta.y);
      if (direction.lengthSq() < 0.0001) {
        ui.status.textContent = 'Gira la vista para ver el recorrido de la pieza.';
        return;
      }
      event.stopImmediatePropagation();
      drag = { id: event.pointerId, position, direction, initial: amount };
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('dragging');
      orbit.enabled = false;
    },
    { capture: true },
  );

  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) {
      if (!challenge && event.pointerType === 'mouse' && event.buttons === 0) {
        hoverPosition = pointer(event);
        invalidate();
      }
      return;
    }
    const fraction = pointer(event).sub(drag.position).dot(drag.direction) / drag.direction.lengthSq();
    amount = THREE.MathUtils.clamp(drag.initial + fraction * (1 - drag.initial), 0, 1);
    place();
  });

  function endDrag() {
    const id = drag.id;
    drag = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.classList.remove('dragging');
    orbit.enabled = true;
  }

  canvas.addEventListener('pointerup', event => {
    if (selection?.id === event.pointerId) {
      const { step: selectedStep, x, y } = selection;
      selection = null;
      if (selectedStep === step && Math.hypot(event.clientX - x, event.clientY - y) < 5) {
        ui.status.textContent = 'Esa pieza no se mueve en este paso.';
      }
    }
    if (drag?.id !== event.pointerId) return;
    endDrag();
    settle();
  });
  for (const eventName of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(eventName, event => {
      if (selection?.id === event.pointerId) selection = null;
      if (drag?.id !== event.pointerId) return;
      amount = drag.initial;
      endDrag();
      place();
    });
  }
  canvas.addEventListener('pointerleave', () => {
    hoverPosition = null;
    namePart();
  });

  ui.advance.addEventListener('click', () => {
    if (drag) return;
    if (!stages[step]) {
      restart(challenge ? 'Reto iniciado.' : 'Nivel iniciado.');
      return;
    }
    if (challenge && amount === 0) assisted++;
    amount = Math.min(1, amount + 0.34);
    if (amount >= snapThreshold) settle();
    else {
      place();
      updateUi(removal ? 'La pieza avanzó hacia fuera.' : 'La pieza se acercó al punto de encaje.');
    }
  });
  ui.hint.addEventListener('click', () => {
    hints = !hints;
    if (challenge && hints) assisted++;
    guide.visible = hints;
    place();
    updateUi(ui.status.textContent);
  });
  ui.camera.addEventListener('click', centerCamera);
  quizStart.addEventListener('click', () => {
    if (!canInspect() || quizView) return;
    quizView = { position: camera.position.clone(), target: orbit.target.clone(), minDistance: orbit.minDistance };
    resetSpin();
    namePart();
    ui.reference.disabled = true;
    ui['view-name'].textContent = 'PRÁCTICA';
    panel.classList.add('quiz-active');
    quiz.start();
  });
  catalog.addEventListener('toggle', () => {
    if (!catalog.open && orbit.minDistance < overviewMinDistance) centerCamera();
    updateSpinButton();
    place();
  });
  explode.addEventListener('input', () => {
    explodedAmount.value = `${explode.value} %`;
    if (explode.valueAsNumber > 0) resetSpin();
    updateSpinButton();
    place();
  });
  catalogPart.addEventListener('change', () => {
    partFunction.textContent = partFunctions[catalogPart.value] ?? '';
    isolatePart.disabled = !catalogPart.value;
    frameButton.disabled = isolatePart.disabled;
    if (isolatePart.disabled) isolatePart.checked = false;
    place();
  });
  isolatePart.addEventListener('change', place);
  frameButton.addEventListener('click', () => {
    const mesh = objects.get(catalogPart.value);
    if (mesh && canInspect()) framePart(camera, orbit, mesh);
  });
  for (const view of ['front', 'side']) {
    const button = document.getElementById(`${view}-view`);
    button.disabled = false;
    button.addEventListener('click', () => {
      if (!drag) setCameraView(camera, orbit, view);
    });
  }
  ui.spin.addEventListener('click', () => {
    if (ui.spin.hidden || ui.spin.disabled) return;
    spinning = !spinning;
    lastSpinFrame = null;
    updateSpinButton();
    invalidate();
    ui.status.textContent = spinning ? 'Girando la rueda.' : 'Giro en pausa.';
  });
  ui.undo.addEventListener('click', () => {
    if (drag || preview || step === 0 || step === stages.length) return;
    if (challenge) assisted++;
    setStep(step - 1, 'Volviste al paso anterior.');
    ui.advance.focus();
  });
  ui.reference.addEventListener('click', () => {
    if (drag) return;
    preview = !preview;
    if (!preview) {
      resetSpin();
      if (orbit.minDistance < overviewMinDistance) centerCamera();
    }
    if (challenge && preview) assisted++;
    guide.visible = hints && !preview;
    place();
    updateUi(preview ? 'Puedes girar la rueda montada para inspeccionarla.' : 'Retomaste el nivel.');
  });
  function restart(message) {
    if (drag) endDrag();
    closeQuiz();
    resetSpin();
    preview = false;
    hints = !challenge;
    attempts = 0;
    assisted = 0;
    centerCamera();
    setStep(0, message);
  }
  ui.reset.addEventListener('click', () => restart('Nivel reiniciado.'));
  ui.mode.addEventListener('change', () => {
    challenge = ui.mode.value === 'challenge';
    restart(challenge ? 'Reto iniciado.' : 'Nivel guiado iniciado.');
  });
  ui.mode.disabled = false;
  ui.reset.disabled = false;
  ui.camera.disabled = false;
  ui.mode.value = challenge ? 'challenge' : 'guided';
  guide.visible = hints;
  place();
  rebuildGuide();
  updateUi(saved && step < stages.length && (step > 0 || amount > 0 || attempts > 0) ? 'Partida recuperada.' : '');
  function draw(time) {
    if (spinning) {
      if (lastSpinFrame !== null) {
        const seconds = Math.min((time - lastSpinFrame) / 1000, 0.05);
        for (const { mesh } of spinningParts) mesh.rotateOnWorldAxis(wheelAxis, seconds * Math.PI);
      }
      lastSpinFrame = time;
    }
    if (hoverPosition) {
      if (!challenge && !drag) namePart(pick(hoverPosition)?.object);
      hoverPosition = null;
    }
    renderer.render(scene, camera);
    return spinning;
  }
}
