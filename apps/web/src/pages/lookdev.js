// Dev-only look-dev page: current look ("Antes") vs premium scale model ("Después").
// Spec: docs/design/visual-and-render-design.md §7. Not part of production builds.
import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createModelLoader } from '../engine/model-loader.js';
import { createRenderer } from '../engine/render/renderer.js';
import { createPostPipeline } from '../engine/render/post-pipeline.js';
import { applySlots, createPhysicalMaterial } from '../engine/render/physical-materials.js';
import { createHeroModel } from '../engine/hero/hero-model.js';
import { parseHeroCatalog } from '../domain/hero-catalog.js';
import { writeExplodeOffsets } from '../domain/explode-path.js';
import { slotForSourceMaterial } from '../engine/render/material-slots.js';
import {
  STUDIO_ENVIRONMENT_INTENSITY,
  createBackdropNode,
  createContactShadow,
  createFloor,
  createKeyLight,
  createRimLight,
  createStudioEnvironment,
  invalidateShadows,
} from '../engine/render/studio.js';
import {
  createTierController,
  effectivePixelRatio,
  initialTier,
  percentile,
  tierSettings,
} from '../engine/render/quality-tiers.js';
import { formatProfile, runLookdevProfile } from './lookdev-profile.js';
import afterUrl from '../../assets/runtime/moto_completa_ao.glb?url';
import beforeUrl from '../../assets/runtime/moto_completa.glb?url';

const get = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const MEASURE_FRAMES = 120;
// ?model=hero previews the Phase 2 hero (ADR 0005): every part movable and pickable.
const HERO = params.get('model') === 'hero';
// ?explode=<0–1> sets the starting explode amount (hero only), e.g. to profile a mid-explode frame.
const START_EXPLODE = Math.min(Math.max(Number(params.get('explode')) || 0, 0), 1);
// ?profile enables GPU timestamp queries and the one-variable profiling run.
const PROFILE = params.has('profile');
// ?ao=off|half|full and ?aa=traa|smaa|fxaa override the tier's post chain from the first frame.
// three r181 can reuse a cached pipeline across chains with different MRT layouts (validation error,
// black frame), so chains are compared reliably only as the first chain of a page load.
const CHAIN_OVERRIDES = Object.fromEntries(
  [
    ['ao', ['off', 'half', 'full']],
    ['aa', ['traa', 'smaa', 'fxaa']],
  ]
    .filter(([key, values]) => values.includes(params.get(key)))
    .map(([key]) => [key, params.get(key)]),
);
const settingsFor = tier => ({ ...tierSettings(tier), ...CHAIN_OVERRIDES });
// ?dpr=<0.5–2> caps the render pixel ratio below the tier's cap, to compare render scales.
const DPR_OVERRIDE = Number(params.get('dpr'));
const pixelRatioFor = tier =>
  Math.min(
    effectivePixelRatio(devicePixelRatio, tier),
    DPR_OVERRIDE >= 0.5 && DPR_OVERRIDE <= 2 ? DPR_OVERRIDE : Infinity,
  );
const status = (text, error = false) => {
  get('status').textContent = text;
  get('status').classList.toggle('error', error);
};

// "Antes": the production bike viewer (src/pages/bike.js) at 1:1 scale (that page scales the model ×10).
function createBeforeScene(model, bounds, renderer) {
  const scene = new Scene();
  scene.background = new Color(0x1c2632);
  scene.fog = new FogExp2(scene.background, 0.47);
  model.traverse(object => {
    if (object.isMesh) object.castShadow = object.receiveShadow = true;
  });
  const key = new DirectionalLight(0xfff1df, 2.35);
  key.position.set(-0.35, 0.5, 0.4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -0.29, bottom: -0.29, right: 0.29, top: 0.29, far: 1.3 });
  key.shadow.normalBias = 0.0018;
  key.shadow.bias = -0.00018;
  const rim = new DirectionalLight(0xa9c8ef, 1.15);
  rim.position.set(0.24, 0.34, -0.4);
  const floor = new Mesh(new PlaneGeometry(4.8, 4.8), new MeshStandardMaterial({ color: 0x1d2937, roughness: 0.89 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = bounds.min.y - 0.0009;
  floor.receiveShadow = true;
  scene.add(model, new HemisphereLight(0xf1f7ff, 0x9cacc1, 0.8), key, rim, floor);
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.78;
  room.dispose();
  pmrem.dispose();
  return scene;
}

// "Después": premium scale model in the procedural studio.
// The hero arrives with its slot materials already built (hero-model.js); applySlots would replace them.
function createAfterScene(model, bounds, renderer, settings, { materialsReady = false } = {}) {
  const scene = new Scene();
  scene.backgroundNode = createBackdropNode();
  scene.environment = createStudioEnvironment(renderer);
  scene.environmentIntensity = STUDIO_ENVIRONMENT_INTENSITY;
  if (!materialsReady) applySlots(model, name => slotForSourceMaterial(name));
  model.traverse(object => {
    if (object.isMesh) object.castShadow = object.receiveShadow = true;
  });
  const size = bounds.getSize(new Vector3());
  const contact = createContactShadow(size.x * 1.15, size.z * 1.9);
  contact.position.set(bounds.getCenter(new Vector3()).x, bounds.min.y + 0.0004, bounds.getCenter(new Vector3()).z);
  const floorRadius = size.x;
  const floor = createFloor(floorRadius);
  floor.position.y = bounds.min.y;
  const rim = createRimLight(bounds.getCenter(new Vector3()));
  scene.add(model, contact, floor, rim, rim.target);
  const rig = { scene, floor, rim, key: null };
  rig.setShadows = shadowMapSize => {
    if (rig.key) {
      scene.remove(rig.key, rig.key.target);
      rig.key.dispose();
    }
    rig.key = createKeyLight(shadowMapSize, floorRadius * 1.1);
    rig.key.target.position.copy(bounds.getCenter(new Vector3()));
    rig.key.position.add(rig.key.target.position);
    scene.add(rig.key, rig.key.target);
    floor.visible = shadowMapSize > 0;
  };
  rig.setShadows(settings.shadowMapSize);
  return rig;
}

function frameCamera(camera, orbit, bounds) {
  const center = bounds.getCenter(new Vector3());
  const radius = bounds.getSize(new Vector3()).length() / 2;
  const distance = (radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.05;
  camera.position.copy(center).add(new Vector3(0.95, 0.38, 1.25).normalize().multiplyScalar(distance));
  camera.near = distance / 50;
  camera.far = distance * 20;
  camera.updateProjectionMatrix();
  orbit.target.copy(center);
  orbit.update();
}

async function loadHero(loader) {
  const [gltf, json] = await Promise.all([
    loader.loadAsync(new URL('../../assets/runtime/hero.glb', import.meta.url).href),
    fetch(new URL('../../assets/runtime/hero-parts.json', import.meta.url)).then(response => {
      if (!response.ok) throw new Error(`hero-parts.json: HTTP ${response.status}`);
      return response.json();
    }),
  ]);
  const catalog = parseHeroCatalog(json);
  const hero = createHeroModel(gltf.scene, catalog, {
    createMaterial: (slot, options) => createPhysicalMaterial(slot, options),
    writeOffsets: (t, out) => writeExplodeOffsets(catalog, t, out),
  });
  // Frame the assembled bike: the meshes' own bounds already include the exploded pose.
  const assembledBounds = new Box3();
  for (const { bounds } of catalog.parts) {
    assembledBounds.expandByPoint(new Vector3(bounds[0], bounds[1], bounds[2]));
    assembledBounds.expandByPoint(new Vector3(bounds[3], bounds[4], bounds[5]));
  }
  hero.setExplode(START_EXPLODE);
  return { ...hero, catalog, assembledBounds };
}

// "Antes" comes from another export with its own origin; centre it on the hero and stand it on the
// same floor for the comparison.
function alignToBounds(model, bounds) {
  const own = new Box3().setFromObject(model);
  const offset = bounds.getCenter(new Vector3()).sub(own.getCenter(new Vector3()));
  offset.y = bounds.min.y - own.min.y;
  model.position.add(offset);
  model.updateMatrixWorld(true);
}

// isActive: the hero is on screen and no profiling run is using the scene.
function setUpHeroControls({ hero, camera, canvas, rig, request, isActive }) {
  const slider = get('explode');
  const label = get('explode-value');
  get('hero-controls').hidden = false;
  document.querySelectorAll('[data-hero]').forEach(element => {
    element.hidden = false;
  });
  slider.value = String(Math.round(START_EXPLODE * 100));
  const showExplode = () => {
    label.textContent = `${slider.value} %`;
  };
  showExplode();
  slider.disabled = false;
  slider.addEventListener('input', () => {
    if (!isActive()) return;
    hero.setExplode(Number(slider.value) / 100);
    // Shadows are static (rendered on demand); moving parts need a fresh map.
    if (rig.key) invalidateShadows(rig.key);
    showExplode();
    request();
  });

  // A click (not a drag) names the part under the pointer, wherever the explode has moved it.
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', event => {
    down = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointerup', event => {
    if (!down || !isActive() || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const id = hero.pickPart(raycaster);
    const part = id ? hero.catalog.byId.get(id) : null;
    get('picked').textContent = part ? `${part.name} · ${hero.catalog.systems.get(part.system).name}` : '—';
  });
}

async function main() {
  const container = get('scene');
  const forceWebGL = params.get('backend') === 'webgl';
  const { renderer, backend } = await createRenderer({ canvas: undefined, forceWebGL, trackTimestamp: PROFILE });
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Moto completa en el estudio de look-dev');
  container.append(canvas);
  get('backend').textContent = backend === 'webgpu' ? 'WebGPU' : 'WebGL2';

  const forcedTier = ['high', 'balanced', 'medium', 'low'].includes(params.get('tier')) ? params.get('tier') : null;
  const startTier =
    forcedTier ??
    initialTier({
      backend,
      coarsePointer: matchMedia('(pointer: coarse)').matches,
      hardwareConcurrency: navigator.hardwareConcurrency,
    });
  // Automatic downgrade re-measures so the reported numbers belong to a single tier.
  const controller =
    forcedTier || PROFILE
      ? null
      : createTierController(startTier, {
          onChange: next => {
            applyTier(next, 'Calidad ajustada automáticamente');
            startMeasure();
          },
        });
  let tier = startTier;

  status('Cargando modelos…');
  const loader = createModelLoader();
  const [after, before, hero] = await Promise.all([
    HERO ? null : loader.loadAsync(afterUrl),
    loader.loadAsync(beforeUrl),
    HERO ? loadHero(loader) : null,
  ]);
  const afterModel = hero?.root ?? after.scene;
  const bounds = hero?.assembledBounds ?? new Box3().setFromObject(afterModel);
  if (hero) alignToBounds(before.scene, bounds);

  const camera = new PerspectiveCamera(38, 1, 0.01, 10);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  frameCamera(camera, orbit, bounds);

  const beforeScene = createBeforeScene(before.scene, bounds, renderer);
  const rig = createAfterScene(afterModel, bounds, renderer, settingsFor(tier), { materialsReady: Boolean(hero) });
  const modelSize = bounds.getSize(new Vector3()).length();
  const pipeline = createPostPipeline(renderer, rig.scene, camera, settingsFor(tier), { modelSize });
  // Counters cover a whole frame (shadow, scene and post passes), not only the last render call.
  // They reset before every pipeline render, so profiled samples keep stable per-pass keys. Every
  // hero render, including TRAA convergence and profiler frames, first uploads the part offsets so
  // the previous-frame offsets catch up and motion vectors stay current.
  renderer.info.autoReset = false;
  const renderPipeline = pipeline.render;
  pipeline.render = () => {
    renderer.info.reset();
    hero?.update();
    renderPipeline();
  };
  let mode = 'after';
  // Debug handle for tuning in the console (dev-only page).
  window.__lookdev = { renderer, camera, orbit, rig, pipeline, hero, request: (frames = 1) => request(frames) };

  // Render on demand: frames are requested by input, damping, measurement or TRAA convergence.
  let pending = 0;
  let measuring = 0;
  let frameTimes = [];
  let last = 0;
  let running = false;
  let profiling = false;
  let resizeDeferred = false;
  const request = (frames = 1) => {
    if (profiling) return;
    pending = Math.max(pending, frames + (mode === 'after' ? pipeline.convergenceFrames : 0));
    if (!running) {
      running = true;
      last = 0;
      requestAnimationFrame(tick);
    }
  };
  function tick(now) {
    if (last) {
      const delta = now - last;
      // Only the "Después" render path is measured; "Antes" is a different, cheaper renderer.
      if (mode === 'after') {
        if (measuring > 0) {
          frameTimes.push(delta);
          measuring--;
          if (measuring === 0) finishMeasure();
        }
        controller?.sample(delta);
      }
    }
    last = now;
    const moving = orbit.update();
    renderer.info.reset();
    renderer.toneMapping = mode === 'after' ? NeutralToneMapping : ACESFilmicToneMapping;
    renderer.toneMappingExposure = mode === 'after' ? 1 : 1.05;
    if (mode === 'after') pipeline.render();
    else renderer.render(beforeScene, camera);
    get('triangles').textContent = renderer.info.render.triangles.toLocaleString('es');
    get('draw-calls').textContent = renderer.info.render.drawCalls.toLocaleString('es');
    // With ?profile every pass writes timestamp queries; drain them so the 2048-slot pool never overflows.
    if (PROFILE)
      renderer
        .resolveTimestampsAsync('render')
        .then(() => renderer.backend.timestampQueryPool.render?.timestamps.clear());
    pending = Math.max(pending - 1, measuring, moving ? 1 : 0);
    if (pending > 0) requestAnimationFrame(tick);
    else running = false;
  }

  function startMeasure() {
    if (mode !== 'after' || profiling) return;
    frameTimes = [];
    measuring = MEASURE_FRAMES;
    orbit.autoRotate = true;
    orbit.autoRotateSpeed = 6;
    get('timing').textContent = 'midiendo…';
    request(MEASURE_FRAMES);
  }
  function finishMeasure() {
    orbit.autoRotate = false;
    const p50 = percentile(frameTimes, 50).toFixed(1);
    const p75 = percentile(frameTimes, 75).toFixed(1);
    get('timing').textContent = `${p50} / ${p75} ms`;
  }

  function applyTier(next, message) {
    tier = next;
    get('tier').value = next;
    const settings = settingsFor(next);
    renderer.setPixelRatio(pixelRatioFor(next));
    pipeline.setSettings(settings);
    rig.setShadows(settings.shadowMapSize);
    if (message) status(message);
    request();
  }

  const resize = () => {
    // A resize mid-profile would overwrite the pixel ratio an experiment set; apply it afterwards.
    if (profiling) {
      resizeDeferred = true;
      return;
    }
    const { clientWidth: width, clientHeight: height } = container;
    renderer.setPixelRatio(pixelRatioFor(tier));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    request();
  };
  new ResizeObserver(resize).observe(container);
  // Moving the window to a screen with another pixel ratio (or zooming) changes DPR without a resize.
  const watchPixelRatio = () => {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        resize();
        watchPixelRatio();
      },
      { once: true },
    );
  };
  watchPixelRatio();
  orbit.addEventListener('change', () => request());

  const setMode = next => {
    mode = next;
    if (next === 'before' && measuring > 0) {
      measuring = 0;
      orbit.autoRotate = false;
      get('timing').textContent = 'medición cancelada';
    }
    // Frame intervals that span a mode switch belong to neither renderer.
    last = 0;
    get('measure').disabled = next !== 'after';
    get('before').setAttribute('aria-pressed', String(next === 'before'));
    get('after').setAttribute('aria-pressed', String(next === 'after'));
    request();
  };
  get('before').addEventListener('click', () => setMode('before'));
  get('after').addEventListener('click', () => setMode('after'));
  get('tier').addEventListener('change', event => {
    controller?.stop();
    applyTier(event.target.value, 'Calidad cambiada manualmente');
  });
  get('measure').addEventListener('click', startMeasure);
  for (const id of ['before', 'after', 'tier', 'measure']) get(id).disabled = false;

  const profileControls = ['before', 'after', 'tier', 'measure', 'profile', ...(hero ? ['explode'] : [])];
  async function profile() {
    if (profiling || mode !== 'after') return;
    profiling = true;
    profileControls.forEach(id => {
      get(id).disabled = true;
    });
    try {
      if (measuring > 0) {
        measuring = 0;
        orbit.autoRotate = false;
        get('timing').textContent = 'medición cancelada';
      }
      pending = 0;
      // Let the on-demand loop finish its current frame so profiled renders are the only ones.
      await new Promise(resolve => {
        const wait = () => (running ? requestAnimationFrame(wait) : resolve());
        wait();
      });
      const settings = settingsFor(tier);
      const pixelRatio = pixelRatioFor(tier);
      const size = `${canvas.width} × ${canvas.height} px (DPR ${pixelRatio})`;
      const results = await runLookdevProfile(
        { renderer, pipeline, rig, model: afterModel, settings, pixelRatio },
        { onProgress: text => status(text), only: (params.get('profile') || '').split(',').filter(Boolean) },
      );
      const chain = Object.entries(CHAIN_OVERRIDES)
        .map(([key, value]) => `${key}=${value}`)
        .join(' ');
      const report = { tier: chain ? `${tier} (${chain})` : tier, backend, size, results };
      window.__lookdev.lastProfile = report;
      get('profile-output').textContent = formatProfile(report);
      get('profile-output').hidden = false;
      console.info(JSON.stringify(report));
      status('Perfil de GPU terminado');
    } catch (error) {
      console.error(error);
      status(`No se pudo perfilar: ${error.message}`, true);
    } finally {
      profiling = false;
      profileControls.forEach(id => {
        get(id).disabled = false;
      });
      if (resizeDeferred) {
        resizeDeferred = false;
        resize();
      }
      request();
    }
  }
  if (PROFILE) {
    get('profile').hidden = false;
    get('profile').disabled = false;
    get('profile').addEventListener('click', profile);
  }

  if (hero) setUpHeroControls({ hero, camera, canvas, rig, request, isActive: () => mode === 'after' && !profiling });

  get('tier').value = tier;
  resize();
  if (PROFILE) {
    if (backend !== 'webgpu') status('El perfil de GPU necesita WebGPU', true);
    else await profile();
    return;
  }
  status(forcedTier ? `Calidad fijada por la URL: ${tier}` : 'Listo. Midiendo el rendimiento inicial…');
  startMeasure();
}

main().catch(error => {
  console.error(error);
  status(`No se pudo iniciar el estudio: ${error.message}`, true);
});
