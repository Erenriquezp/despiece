// Experience shell entry (ADR 0004, ADR 0008): one stage, one hero, acts mounted by route.
// Poster and headline are already on screen from the HTML; this boots the 3D and the story.
import { Box3, Vector3 } from 'three/webgpu';
import { formatRoute, parseRoute } from '../domain/router.js';
import { parseHeroCatalog } from '../domain/hero-catalog.js';
import { departureTimes, writeExplodeOffsets } from '../domain/explode-path.js';
import { boundsTable } from '../domain/framing.js';
import { createModelLoader } from '../engine/model-loader.js';
import { createHeroModel } from '../engine/hero/hero-model.js';
import { createPhysicalMaterial } from '../engine/render/physical-materials.js';
import { createStage } from '../engine/stage/stage.js';
import { createActSwitcher } from '../features/experience/acts.js';
import { mountIntro } from '../features/experience/act-intro.js';
import { mountExplore } from '../features/experience/act-explore.js';
import { createNavbar } from '../features/experience/navbar.js';
import { createPartChip } from '../features/experience/part-chip.js';
import { createScrollProgress } from '../features/experience/scroll-progress.js';

const HERO_URL = new URL('../../assets/runtime/hero.glb', import.meta.url).href;
const CATALOG_URL = new URL('../../assets/runtime/hero-parts.json', import.meta.url).href;
const MANIFEST_URL = new URL('../../assets/runtime/manifest.json', import.meta.url).href;

const fetchJson = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
};

document.addEventListener('animationstart', () => performance.mark('first-motion'), { once: true });

async function createScene(catalog, params) {
  if (params.has('nogl')) return null;
  try {
    const stage = await createStage({
      container: document.getElementById('scene'),
      canvasLabel: 'La moto de construcción, pieza a pieza',
      forceWebGL: params.get('backend') === 'webgl',
    });
    const gltf = await createModelLoader().loadAsync(HERO_URL);
    const hero = createHeroModel(gltf.scene, catalog, {
      createMaterial: (slot, options) => createPhysicalMaterial(slot, options),
      writeOffsets: (t, out) => writeExplodeOffsets(catalog, t, out),
    });
    return { stage, hero };
  } catch (error) {
    // No WebGPU or WebGL2, or the model failed: the poster and the story text still work.
    console.warn('3D unavailable, keeping the poster:', error);
    return null;
  }
}

/** Box covering every sample of the table: all the room the hero may need. */
function reachOf(table) {
  const box = new Box3();
  for (let i = 0; i < table.length; i += 6) {
    box.expandByPoint(new Vector3(table[i], table[i + 1], table[i + 2]));
    box.expandByPoint(new Vector3(table[i + 3], table[i + 4], table[i + 5]));
  }
  return box;
}

async function main() {
  const route = parseRoute(location.pathname, location.search);
  if ('redirect' in route) {
    location.replace(route.redirect);
    return;
  }
  const params = new URLSearchParams(location.search);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const [catalog, manifest] = await Promise.all([
    fetchJson(CATALOG_URL).then(parseHeroCatalog),
    fetchJson(MANIFEST_URL).catch(() => null),
  ]);
  const table = boundsTable(catalog);
  const departures = departureTimes(catalog).sort();
  const heroBytes = manifest?.resources
    .filter(item => /hero(\.glb|-parts\.json)$/.test(item.file))
    .reduce((sum, item) => sum + item.bytes, 0);

  const scene = await createScene(catalog, params);
  const stage = scene?.stage ?? null;
  const hero = scene?.hero ?? null;
  if (!scene) document.documentElement.dataset.gl = 'off';

  // Acts receive copies of the context, so the scroll listener lives here in the closure.
  let progressListener = null;
  const progress = createScrollProgress({
    reducedMotion,
    onChange: () => {
      stage?.request();
      progressListener?.();
    },
  });
  const navbar = createNavbar(document.querySelector('.navbar'), { getProgress: () => progress.target });

  const context = {
    stage,
    hero,
    catalog,
    table,
    departures,
    progress,
    navbar,
    reducedMotion,
    facts: heroBytes ? { bytes: heroBytes } : null,
    chip: null,
    navigate,
    /** Run `listener` on every scroll; returns the unsubscribe function. */
    onProgress(listener) {
      progressListener = listener;
      return () => {
        if (progressListener === listener) progressListener = null;
      };
    },
  };

  if (stage) {
    const assembled = new Float32Array(table.subarray(0, 6));
    const modelSize = Math.hypot(assembled[3] - assembled[0], assembled[4] - assembled[1], assembled[5] - assembled[2]);
    stage.setModel(hero.root, reachOf(table), { modelSize });
    stage.onBeforeRender(() => hero.update());
    context.chip = createPartChip(document.querySelector('.part-chip'), {
      canvas: stage.renderer.domElement,
      camera: stage.camera,
      hero,
      catalog,
      // In the story only when the scroll is at rest; in Explore whenever the pointer rests.
      isEnabled: () => acts.current() === 'explore' || Math.abs(progress.value - progress.target) < 1e-3,
    });
  } else {
    context.chip = { hide() {}, pickAt: () => null, showAt() {} };
  }

  const acts = createActSwitcher({
    intro: (ctx, _route) => mountIntro(ctx, { fromExplore: ctx.fromExplore }),
    explore: (ctx, next) => mountExplore(ctx, next),
  });

  function show(next) {
    acts.show(next, { ...context, fromExplore: acts.current() === 'explore' });
    navbar.setCurrent(formatRoute(next));
  }

  function navigate(next) {
    const path = formatRoute(next);
    if (path !== location.pathname) history.pushState(null, '', path);
    show(next);
  }

  // Internal links switch acts without reloading.
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-route]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    const next = parseRoute(link.getAttribute('data-route'));
    if ('redirect' in next) return;
    if (next.act === 'intro' && acts.current() === 'intro') window.scrollTo({ top: 0, behavior: 'smooth' });
    navigate(next);
  });
  window.addEventListener('popstate', () => {
    const next = parseRoute(location.pathname, location.search);
    if (!('redirect' in next)) show(next);
  });

  show(route);

  if (stage) {
    // Cross-fade from the poster once the first frames with the hero are on screen.
    let frames = 0;
    const unsubscribe = stage.onFrame(() => {
      frames += 1;
      if (frames < 3) return true;
      document.getElementById('stage').classList.add('ready');
      performance.mark('hero-interactive');
      queueMicrotask(unsubscribe);
      return false;
    });
  }
}

main().catch(error => {
  console.warn('Experience failed to start:', error);
  document.documentElement.dataset.gl = 'off';
});
