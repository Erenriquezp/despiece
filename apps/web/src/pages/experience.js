// Experience shell entry (ADR 0004, ADR 0008): one stage, one hero, acts mounted by route.
// The poster and the headline are already on screen from the HTML. The DOM story and routing start
// first; the 3D joins when it is ready (or never, and the story still works).
import { Box3, Vector3 } from 'three/webgpu';
import { MISSIONS } from '@despiece/assembly-core';
import { formatRoute, parseRoute } from '../domain/router.js';
import { viewTitle } from '../domain/view-title.js';
import { parseHeroCatalog } from '../domain/hero-catalog.js';
import { departureTimes, writeExplodeOffsets } from '../domain/explode-path.js';
import { boundsTable } from '../domain/framing.js';
import { loadInWorkers } from '../engine/model-loader.js';
import { createHeroModel, prepareHeroGeometries } from '../engine/hero/hero-model.js';
import { createPhysicalMaterial } from '../engine/render/physical-materials.js';
import { createStage } from '../engine/stage/stage.js';
import { createActSwitcher } from '../features/experience/acts.js';
import { mountIntro } from '../features/experience/act-intro.js';
import { mountExplore } from '../features/experience/act-explore.js';
import { mountMission } from '../features/missions/act-mission.js';
import { mountWorkshop } from '../features/missions/act-workshop.js';
import { mountShowroom } from '../features/showroom/act-showroom.js';
import { createSoundToggle } from '../features/audio/sound-toggle.js';
import { createSound } from '../features/audio/sound.js';
import { createOnline } from '../features/online/online.js';
import { browserStorage } from '../storage.js';
import { createNavbar } from '../features/experience/navbar.js';
import { chipEnabled, createPartChip } from '../features/experience/part-chip.js';
import { createProgressPanel } from '../features/experience/progress-panel.js';
import { createSavedProgress } from '../features/experience/saved-progress.js';
import { createScrollProgress } from '../features/experience/scroll-progress.js';

const HERO_URL = new URL('../../assets/runtime/hero.glb', import.meta.url).href;
const CATALOG_URL = new URL('../../assets/runtime/hero-parts.json', import.meta.url).href;
const MANIFEST_URL = new URL('../../assets/runtime/manifest.json', import.meta.url).href;
const NO_CHIP = Object.freeze({ hide() {}, pickAt: () => null, showAt() {} });

const fetchJson = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
};

/** Box covering every sample of the table: all the room the hero may need. */
function reachOf(table) {
  const box = new Box3();
  for (let i = 0; i < table.length; i += 6) {
    box.expandByPoint(new Vector3(table[i], table[i + 1], table[i + 2]));
    box.expandByPoint(new Vector3(table[i + 3], table[i + 4], table[i + 5]));
  }
  return box;
}

/** Stage + hero on screen, or null. Anything created before a failure is released. */
async function createScene(catalog, table, params) {
  if (params.has('nogl')) return null;
  let stage = null;
  let hero = null;
  let explode = 0;
  try {
    const loading = loadInWorkers(HERO_URL); // while the renderer starts
    loading.catch(() => {}); // heard below
    stage = await createStage({
      container: document.getElementById('scene'),
      canvasLabel: 'La moto de construcción, pieza a pieza',
      forceWebGL: params.get('backend') === 'webgl',
    });
    const gltf = await loading;
    const geometries = await prepareHeroGeometries(gltf.scene, catalog);
    hero = createHeroModel(gltf.scene, catalog, {
      geometries,
      createMaterial: (slot, options) => createPhysicalMaterial(slot, options),
      writeOffsets(t, out) {
        writeExplodeOffsets(catalog, t, out);
        explode = t;
      },
    });
    const assembled = table.subarray(0, 6);
    const modelSize = Math.hypot(assembled[3] - assembled[0], assembled[4] - assembled[1], assembled[5] - assembled[2]);
    stage.onBeforeRender(() => hero.update());
    await stage.setModel(hero.root, reachOf(table), { modelSize, gradually: true });
    return {
      stage,
      hero,
      heroExplode: () => explode,
      captureHeroAppearance() {
        const pose = explode;
        const tints = hero.tints.texture.image.data.slice();
        return () => {
          hero.setExplode(pose);
          for (let index = 0; index < catalog.byIndex.length; index++) {
            const row = index * 4;
            hero.tints.set(index, tints[row], tints[row + 1], tints[row + 2], tints[row + 3]);
          }
          stage.studio?.invalidateShadows();
          stage.request();
        };
      },
    };
  } catch (error) {
    // No WebGPU or WebGL2, or the model failed: keep the poster; the story text still works.
    console.warn('3D unavailable, keeping the poster:', error);
    hero?.dispose();
    stage?.dispose();
    return null;
  }
}

/** The browser took the GPU away: the poster instead of a frozen or black canvas, and a way back. */
function showStageLost() {
  document.getElementById('stage').classList.remove('ready');
  const notice = document.createElement('div');
  notice.className = 'stage-lost glass';
  notice.setAttribute('role', 'alert');
  const text = document.createElement('p');
  text.textContent = 'El 3D se ha detenido. Recarga para seguir donde estabas.';
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.className = 'pill ink';
  reload.textContent = 'Recargar';
  reload.addEventListener('click', () => location.reload());
  notice.append(text, reload);
  document.body.append(notice);
}

async function main() {
  const route = parseRoute(location.pathname, location.search);
  if ('redirect' in route) {
    location.replace(route.redirect);
    return;
  }
  const params = new URLSearchParams(location.search);
  const posterMode = params.has('poster');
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

  // Acts receive copies of the context, so shared listeners live here in the closure.
  let progressListener = null;
  let stage = null;
  const progress = createScrollProgress({
    reducedMotion,
    onChange: () => {
      stage?.request();
      progressListener?.();
    },
  });
  const navbar = createNavbar(document.querySelector('.navbar'), { getProgress: () => progress.target });
  const savedProgress = createSavedProgress(browserStorage);
  const online = createOnline({ storage: browserStorage });
  const sound = createSound({ storage: browserStorage, reducedMotion });
  document
    .querySelector('.navbar-end')
    .append(createSoundToggle(sound, { className: 'navbar-sound', text: false }).element);
  const progressPanel = createProgressPanel(document.querySelector('.navbar'), {
    storage: browserStorage,
    progress: savedProgress,
  });

  const context = {
    stage: null,
    hero: null,
    captureHeroAppearance: null,
    heroExplode: null,
    storage: browserStorage,
    savedProgress,
    sound,
    online,
    catalog,
    table,
    departures,
    progress,
    navbar,
    reducedMotion,
    posterMode,
    facts: heroBytes ? { bytes: heroBytes } : null,
    chip: NO_CHIP,
    navigate,
    settle,
    /** Run `listener` on every scroll; returns the unsubscribe function. */
    onProgress(listener) {
      progressListener = listener;
      return () => {
        if (progressListener === listener) progressListener = null;
      };
    },
  };

  const acts = createActSwitcher({
    intro(ctx, _route, { signal }) {
      if (signal.aborted) return null;
      const restoreHero = ctx.captureHeroAppearance?.();
      if (ctx.resetStoryScroll) window.scrollTo({ top: 0, behavior: 'auto' });
      const intro = mountIntro(ctx, { fromExplore: ctx.fromExplore });
      return {
        dispose() {
          intro.dispose();
          restoreHero?.();
        },
      };
    },
    explore: mountExplore,
    mission: mountMission,
    showroom: mountShowroom,
    workshop: mountWorkshop,
  });

  let shownPath = null;
  const storyTitle = document.title;
  const names = {
    missions: Object.fromEntries(Object.values(MISSIONS).map(({ id, title }) => [id, title])),
    systems: Object.fromEntries([...catalog.systems.values()].map(({ id, name }) => [id, name])),
  };
  function announce(next) {
    shownPath = formatRoute(next);
    navbar.setCurrent(next.act === 'showroom' ? '/showroom' : shownPath);
    document.title = viewTitle(next, names) ?? storyTitle;
  }
  /** The act on screen now stands for `next`: a new address, and nothing is mounted again. */
  function settle(next) {
    history.replaceState(null, '', formatRoute(next));
    announce(next);
  }
  /** @param {import('../domain/router.js').Route} next @param {{ traversal?: boolean }} [options] */
  function show(next, { traversal = false } = {}) {
    context.chip.hide();
    // The act remounts on the same path when the 3D arrives: a panel the visitor opened stays open.
    if (formatRoute(next) !== shownPath) progressPanel.close();
    progressPanel.render(); // a mission may have been played since
    // Coming back (Back) from Explore returns to the end of the story; a fresh visit starts at the top.
    const returningToStory = acts.current() === 'explore' && next.act === 'intro';
    announce(next);
    return acts.show(next, {
      ...context,
      // Read now: the outgoing act puts the hero back before the next one mounts.
      explodeFrom: context.heroExplode?.() ?? 0,
      fromExplore: returningToStory && traversal,
      resetStoryScroll: returningToStory && !traversal,
    });
  }

  function reportTransitionError(error) {
    console.error('Act transition failed:', error);
  }

  /** @param {{ replace?: boolean, state?: object }} [options] */
  function navigate(next, { replace = false, state = null } = {}) {
    const path = formatRoute(next);
    if (replace) history.replaceState(state, '', path);
    else if (path !== location.pathname) history.pushState(state, '', path);
    show(next).catch(reportTransitionError);
  }

  // Internal links switch acts without reloading.
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-route]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    const next = parseRoute(link.getAttribute('data-route'));
    if ('redirect' in next) return;
    if (next.act === 'intro' && acts.current() === 'intro')
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    navigate(next);
  });
  window.addEventListener('popstate', () => {
    const next = parseRoute(location.pathname, location.search);
    if (!('redirect' in next)) show(next, { traversal: true }).catch(reportTransitionError);
  });

  // The story and routing work right away, before (and without) the 3D.
  await show(route);

  const scene = await createScene(catalog, table, params);
  if (!scene) {
    document.documentElement.dataset.gl = 'off';
    // A shared view hides the navbar to show the bike alone; without 3D the visitor needs it.
    if (acts.current() === 'showroom') navbar.setForced(true);
    return;
  }
  stage = scene.stage;
  stage.onLost(showStageLost);
  if (posterMode) {
    // Capture must copy the canvas in the same task as the render.
    window.__shell = {
      renderOnce() {
        stage.pipeline.render();
        return stage.renderer.domElement;
      },
    };
  }
  window.__sound = () => sound.debug;
  // Read-only view for tests and the console: where every part is drawn and how it is tinted.
  window.__hero = () => ({
    offsets: [...scene.hero.partOffsets.current.image.data],
    tints: [...scene.hero.tints.texture.image.data],
  });
  Object.assign(context, {
    stage,
    hero: scene.hero,
    captureHeroAppearance: scene.captureHeroAppearance,
    heroExplode: scene.heroExplode,
    chip: createPartChip(document.querySelector('.part-chip'), {
      canvas: stage.renderer.domElement,
      camera: stage.camera,
      hero: scene.hero,
      catalog,
      // In the story only when the scroll is at rest; in Explore whenever the pointer rests.
      isEnabled: () =>
        chipEnabled({ act: acts.current(), storyAtRest: Math.abs(progress.value - progress.target) < 1e-3 }),
    }),
  });
  // Use the same transition and focus path when 3D joins the visitor's current route.
  const current = parseRoute(location.pathname, location.search);
  await show('redirect' in current ? { act: 'intro' } : current);

  // Cross-fade from the poster once the hero has rendered and TRAA has converged.
  let frames = 0;
  const unsubscribe = stage.onFrame(() => {
    frames += 1;
    if (frames < 3 + (stage.pipeline?.convergenceFrames ?? 0)) return true;
    document.getElementById('stage').classList.add('ready');
    performance.mark('hero-interactive');
    queueMicrotask(unsubscribe);
    return false;
  });
}

main().catch(error => {
  console.warn('Experience failed to start:', error);
  document.documentElement.dataset.gl = 'off';
});
