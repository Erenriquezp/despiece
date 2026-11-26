import { viewerPalette } from '../engine/viewer-palette.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createModelLoader } from '../engine/model-loader.js';
import modelUrl from '../../assets/runtime/moto_completa.glb?url';
import previewUrl from '../../assets/runtime/moto_estudio.webp?url';
import { moveCamera } from '../engine/camera.js';
import { renderOnDemand } from '../engine/render-on-demand.js';
import { systems } from '../domain/bike-systems.js';

const get = id => document.getElementById(id);
const fallback = get('atlas-fallback');
const hotspotLayer = get('hotspots');
const status = get('atlas-status');
const links = get('system-links');
const scale = 10;
let active = null;
let viewer;
fallback.src = previewUrl;

function select(system) {
  active = system;
  get('system-title').textContent = system.title;
  get('system-detail').textContent = system.detail;
  links.replaceChildren();
  for (const [href, text] of system.links) {
    const link = document.createElement('a');
    link.className = 'workshop-link';
    link.href = href;
    link.textContent = text;
    links.append(link);
  }
  for (const item of controls) {
    const selected = item.system === system;
    item.button.setAttribute('aria-pressed', String(selected));
    item.hotspot.setAttribute('aria-pressed', String(selected));
  }
  viewer?.focus(system);
}

const controls = systems.map((system, index) => {
  const number = String(index + 1).padStart(2, '0');
  const button = document.createElement('button');
  const marker = document.createElement('span');
  marker.textContent = number;
  button.type = 'button';
  button.dataset.system = system.id;
  button.append(marker, system.title);
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => select(system));
  get('systems').append(button);
  const hotspot = document.createElement('button');
  hotspot.className = 'atlas-hotspot';
  hotspot.dataset.system = system.id;
  hotspot.type = 'button';
  hotspot.textContent = number;
  hotspot.setAttribute('aria-label', `Localizar ${system.title}`);
  hotspot.setAttribute('aria-pressed', 'false');
  hotspot.addEventListener('click', () => select(system));
  hotspotLayer.append(hotspot);
  return { system, button, hotspot };
});

status.textContent = 'Cargando modelo 3D…';
try {
  const { scene } = await createModelLoader().loadAsync(modelUrl, event => {
    if (event.lengthComputable && event.total > 0) {
      const percent = Math.round((event.loaded / event.total) * 100);
      status.textContent = percent < 100 ? `Cargando modelo 3D… ${percent} %` : 'Preparando el visor…';
    }
  });
  viewer = start(scene);
  if (active) viewer.focus(active);
  status.textContent = '';
} catch (error) {
  console.warn('Vista 3D no disponible', error);
  status.textContent = 'Puedes consultar la imagen y abrir las actividades desde la lista.';
}

function start(model) {
  const container = get('scene');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1c2632);
  scene.fog = new THREE.FogExp2(scene.background, 0.047);
  model.scale.setScalar(scale);
  model.traverse(object => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  scene.add(model, new THREE.HemisphereLight(viewerPalette.sky, viewerPalette.ground, 0.8));
  const key = new THREE.DirectionalLight(viewerPalette.key, 2.35);
  key.position.set(-3.5, 5, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = key.shadow.camera.bottom = -2.9;
  key.shadow.camera.right = key.shadow.camera.top = 2.9;
  key.shadow.camera.far = 13;
  key.shadow.normalBias = 0.018;
  key.shadow.bias = -0.00018;
  const rim = new THREE.DirectionalLight(0xa9c8ef, 1.15);
  rim.position.set(2.4, 3.4, -4);
  scene.add(key, rim);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(48, 48),
    new THREE.MeshStandardMaterial({ color: 0x1d2937, roughness: 0.89 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = new THREE.Box3().setFromObject(model).min.y - 0.009;
  floor.receiveShadow = true;
  scene.add(floor);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(environment, 0.04).texture;
  scene.environmentIntensity = 0.78;
  environment.dispose();
  pmrem.dispose();
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Visor de la moto completa');
  canvas.setAttribute('aria-describedby', 'view-keyboard');
  container.append(canvas);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.03, 35);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.enablePan = false;
  orbit.minDistance = 1.35;
  orbit.maxDistance = 13;
  orbit.maxPolarAngle = Math.PI * 0.499;
  const direction = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const points = controls.map(item => new THREE.Vector3(...item.system.point).multiplyScalar(scale));
  const invalidate = renderOnDemand(orbit, draw);
  let transition = null;
  function setView(view, system, animate = true) {
    const multiplier = Math.min(2, Math.max(1, 1.22 / camera.aspect));
    const target = new THREE.Vector3(0, 0.18, 0);
    direction.set(view === 'lateral' ? 0 : -1.42, view === 'lateral' ? 0.02 : 1.25, 5.55);
    if (view === 'focus') {
      target.fromArray(system.target).multiplyScalar(scale);
      direction.set(system.id === 'rueda' ? -1.18 : 1.02, 0.62, 2.62);
    }
    const position = target.clone().addScaledVector(direction, multiplier);
    if (animate && !reducedMotion.matches) {
      transition = {
        start: performance.now(),
        position,
        target,
        fromPosition: camera.position.clone(),
        fromTarget: orbit.target.clone(),
      };
    } else {
      transition = null;
      orbit.target.copy(target);
      camera.position.copy(position);
      orbit.update();
    }
    invalidate();
  }

  function resize() {
    const { clientWidth, clientHeight } = container;
    camera.aspect = clientWidth / Math.max(1, clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
    invalidate();
  }

  const overview = get('overview');
  const lateral = get('lateral');
  const toggleHotspots = get('toggle-hotspots');
  let hotspotsVisible = true;
  overview.addEventListener('click', () => setView('overview'));
  lateral.addEventListener('click', () => setView('lateral'));
  orbit.addEventListener('start', () => {
    transition = null;
  });
  canvas.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Home') setView('overview');
    else if (!moveCamera(camera, orbit, event.key)) return;
    else transition = null;
    event.preventDefault();
  });
  resize();
  setView('overview', null, false);
  new ResizeObserver(resize).observe(container);
  overview.disabled = false;
  lateral.disabled = false;
  hotspotLayer.hidden = false;
  toggleHotspots.disabled = false;
  toggleHotspots.addEventListener('click', () => {
    hotspotsVisible = !hotspotsVisible;
    hotspotLayer.hidden = !hotspotsVisible;
    toggleHotspots.setAttribute('aria-pressed', String(hotspotsVisible));
    toggleHotspots.textContent = hotspotsVisible ? 'Ocultar puntos' : 'Mostrar puntos';
    invalidate();
  });
  fallback.hidden = true;
  function draw(time) {
    if (transition) {
      const progress = THREE.MathUtils.clamp((time - transition.start) / 380, 0, 1);
      const eased = 1 - (1 - progress) ** 3;
      camera.position.lerpVectors(transition.fromPosition, transition.position, eased);
      orbit.target.lerpVectors(transition.fromTarget, transition.target, eased);
      orbit.update();
      if (progress === 1) transition = null;
    }
    renderer.render(scene, camera);
    if (hotspotsVisible) {
      points.forEach((point, index) => {
        projected.copy(point).project(camera);
        const { x, y, z } = projected;
        const hotspot = controls[index].hotspot;
        hotspot.hidden = z < -1 || z > 1 || Math.abs(x) > 0.91 || Math.abs(y) > 0.88;
        if (!hotspot.hidden) {
          hotspot.style.left = `${(x + 1) * 50}%`;
          hotspot.style.top = `${(1 - y) * 50}%`;
        }
      });
    }
    return Boolean(transition);
  }
  return { focus: system => setView('focus', system) };
}
