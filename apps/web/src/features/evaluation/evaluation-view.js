import { viewerPalette } from '../../engine/viewer-palette.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createModelLoader } from '../../engine/model-loader.js';
import wheel from '../../../assets/runtime/rueda_delantera.glb?url';
import drive from '../../../assets/runtime/transmision.glb?url';
import suspension from '../../../assets/runtime/suspension.glb?url';
import { moveCamera } from '../../engine/camera.js';
import { renderOnDemand } from '../../engine/render-on-demand.js';

const systems = {
  wheel: { url: wheel, name: 'RUEDA DELANTERA', scale: 13, target: [0.1, 0.45, 0], camera: [1.3, 0.9, 3.5] },
  drive: { url: drive, name: 'TRANSMISIÓN', scale: 14, target: [0.05, 0.08, 0], camera: [0.75, 0.95, 3.35] },
  suspension: { url: suspension, name: 'SUSPENSIÓN', scale: 18, target: [0, 0.04, 0], camera: [-1.35, 0.77, 3.06] },
};

export function createEvaluationView(container, onPick) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(viewerPalette.background);
  scene.add(new THREE.HemisphereLight(viewerPalette.sky, viewerPalette.ground, 2.2));
  const light = new THREE.DirectionalLight(viewerPalette.key, 3);
  light.position.set(-2, 4, 4);
  scene.add(light);
  const grid = new THREE.GridHelper(12, 48, viewerPalette.gridMajor, viewerPalette.gridMinor);
  grid.position.y = -0.78;
  scene.add(grid);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Modelo de la evaluación');
  canvas.setAttribute('aria-describedby', 'view-keyboard');
  container.append(canvas);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 25);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.enablePan = false;
  orbit.minDistance = 0.65;
  orbit.maxDistance = 9;
  orbit.maxPolarAngle = Math.PI * 0.55;
  const ray = new THREE.Raycaster();
  const loader = createModelLoader();
  const cached = new Map();
  let visible = null;
  let system;
  let pending = 0;
  let pointerStart = null;
  const invalidate = renderOnDemand(orbit, () => {
    renderer.render(scene, camera);
  });

  function resize() {
    const { clientWidth, clientHeight } = container;
    camera.aspect = clientWidth / Math.max(1, clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
    invalidate();
  }
  function center() {
    if (!system) return;
    orbit.target.fromArray(system.target);
    const fit = Math.min(1.95, Math.max(1, 1.12 / camera.aspect));
    camera.position.copy(orbit.target).addScaledVector(new THREE.Vector3(...system.camera), fit);
    orbit.update();
    invalidate();
  }
  function clear() {
    pending++;
    if (visible) scene.remove(visible);
    visible = null;
    invalidate();
  }
  async function show(id) {
    clear();
    const version = pending;
    const next = systems[id];
    if (!cached.has(id)) {
      const load = loader
        .loadAsync(next.url)
        .then(({ scene: model }) => {
          model.scale.setScalar(next.scale);
          model.traverse(part => {
            if (part.isMesh) part.material = part.material.clone();
          });
          return model;
        })
        .catch(error => {
          cached.delete(id);
          throw error;
        });
      cached.set(id, load);
    }
    const model = await cached.get(id);
    if (version !== pending) return null;
    system = next;
    visible = model;
    visible.traverse(part => {
      if (part.isMesh) part.material.emissive.setHex(0);
    });
    scene.add(visible);
    center();
    return system.name;
  }
  function reveal(ids) {
    for (const id of ids) {
      const part = visible?.getObjectByName(id);
      if (part?.isMesh) {
        part.material.emissive.setHex(viewerPalette.selection);
        part.material.emissiveIntensity = 0.34;
      }
    }
    invalidate();
  }
  canvas.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Home') center();
    else if (!system || !moveCamera(camera, orbit, event.key)) return;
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
    if (distance > 5 || !visible) return;
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      (2 * (event.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (event.clientY - rect.top)) / rect.height,
    );
    scene.updateMatrixWorld(true);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(visible, true)[0];
    if (hit) onPick(hit.object.name);
  });
  new ResizeObserver(resize).observe(container);
  resize();
  return { show, clear, center, reveal };
}
