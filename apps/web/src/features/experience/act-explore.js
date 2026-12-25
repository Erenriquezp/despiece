// Act 2 — «Explorar», the bike as an exploded drawing: the names of its systems around it, a slider to
// open and close it, and a card for the chosen system. On a phone the names and the card share a sheet
// at the bottom (UI refresh, docs/design/2026-12-25-ui-refresh-design.md).
import { Vector3 } from 'three/webgpu';
import { boundsAt, clusterBounds, fitBoxes } from '../../domain/framing.js';
import { freeArea } from '../../domain/free-area.js';
import { SYSTEM_CONTENT, SYSTEM_ORDER } from '../../domain/systems-content.js';
import { button, element } from '../missions/dom.js';
import { icon } from '../missions/icons.js';
import { VIEW_DIRECTION } from './act-intro.js';
import { createCalloutLines } from './callout-lines.js';
import { createOrbitView } from './orbit-view.js';
import { createSeparation } from './separation.js';
import { createSystemCard } from './system-card.js';
import { createSystemTinter } from './system-tints.js';

const DIMMED = 0.8;
// How open the bike is. A chosen system reads as itself only when the bike is nearly closed: fully
// open, the engine is a cloud of loose pieces.
const OPEN = Object.freeze({ overview: 1, system: 0.35, isolated: 0.2 });
const NAVBAR = 72; // CSS pixels
const SLIDER = 64;
const ROOM = 0.7; // of the free area: a chosen system keeps some of the bike around it

/**
 * @param {object} context  see pages/experience.js
 * @param {{ system: string | null }} route
 * @param {{ signal: AbortSignal }} options
 */
export function mountExplore(context, route, { signal }) {
  if (signal.aborted) return null;
  const { stage, hero, catalog, table, navigate, navbar, chip, reducedMotion, explodeFrom = 0 } = context;
  const restoreHero = context.captureHeroAppearance?.();
  const root = document.documentElement;
  const previousAct = root.dataset.act;
  root.dataset.act = 'explore';
  navbar.setForced(true);
  window.scrollTo({ top: 0, behavior: 'auto' });
  const section = document.querySelector('.explore');
  section.hidden = false;
  const cleanups = [];
  const systems = SYSTEM_ORDER.filter(id => catalog.parts.some(part => part.system === id));
  const pieces = id => catalog.parts.filter(part => part.system === id).length;
  let current = null;
  let isolated = false;
  let pointed = null; // the system whose name is under the pointer
  let lit = null; // the pieces of the chosen system to tell apart

  // History: opening a card from the overview pushes an entry (Back closes it); switching between
  // systems replaces it; closing goes back to the overview entry instead of stacking a new one.
  const open = id =>
    navigate({ act: 'explore', system: id }, current ? { replace: true } : { state: { fromOverview: true } });
  const close = () => {
    if (history.state?.fromOverview) history.back();
    else navigate({ act: 'explore', system: null }, { replace: true });
  };

  // The names: one button per system (colour dot, name and pieces; colour never alone).
  const group = element('div', 'systems');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Sistemas de la moto');
  const names = new Map(
    systems.map(id => {
      const name = button('system', '', () => open(id));
      name.dataset.focusKey = `system:${id}`;
      const dot = element('i', 'dot');
      dot.style.background = SYSTEM_CONTENT[id].color;
      name.append(dot, element('span', '', catalog.systems.get(id).name), element('small', '', String(pieces(id))));
      const point = to => () => {
        pointed = to;
        paint();
      };
      name.addEventListener('pointerenter', event => event.pointerType === 'mouse' && point(id)());
      name.addEventListener('pointerleave', point(null));
      group.append(name);
      return [id, name];
    }),
  );
  const card = createSystemCard(catalog, systems, {
    onOpen: open,
    onIsolate: () => {
      isolated = !isolated;
      showIsolation();
      separate(isolated ? OPEN.isolated : OPEN.system);
      frame();
    },
    onPiece: parts => {
      lit = parts;
      paint();
    },
  });
  const back = button('explore-back', '', close);
  back.dataset.focusKey = 'explore-back';
  back.append(icon('back'), 'Toda la moto');
  const heading = element('div', 'explore-heading');
  heading.append(
    element('h1', '', 'Explorar'),
    element('p', '', `${catalog.parts.length} piezas en ${systems.length} sistemas`),
  );
  const sheet = element('div', 'explore-sheet');
  sheet.append(heading, group, back, card.element);
  section.replaceChildren(sheet);
  const lines = createCalloutLines(section, names);
  cleanups.push(() => {
    section.replaceChildren();
    section.hidden = true;
    delete section.dataset.system;
    section.style.removeProperty('--covered');
  });

  // The slider: how open the bike is.
  let separation = null;
  let separationGoal = OPEN.overview;
  const slider = element('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '100';
  slider.setAttribute('aria-label', 'Separación de las piezas');
  const separator = element('div', 'separator');
  separator.append(element('span', '', 'Armada'), slider, element('span', '', 'Separada'));
  function showSeparation() {
    const percent = Math.round(separationGoal * 100);
    slider.value = String(percent);
    slider.style.setProperty('--value', `${percent}%`);
    slider.setAttribute('aria-valuetext', percent === 0 ? 'Armada' : `Separada al ${percent} %`);
  }
  function separate(to) {
    separationGoal = to;
    showSeparation();
    separation?.to(to);
  }

  // 3D: tints, camera and explode (only with a stage).
  const tinter = hero && createSystemTinter(hero, catalog, SYSTEM_ORDER, SYSTEM_CONTENT);
  let orbit = null;
  function paint() {
    if (!stage) return;
    for (const id of systems) {
      if (!current)
        tinter.set(id, 'system', id === pointed ? 1 : 0); // real finishes until one is chosen
      else if (id !== current) tinter.set(id, 'backdrop', DIMMED);
      else if (lit) tinter.single(id, lit, DIMMED);
      else tinter.set(id, 'system', isolated ? 0 : 1);
    }
    stage.request();
  }
  function showIsolation() {
    card.setIsolated(isolated);
    if (!stage) return;
    for (const id of systems) hero.setHidden(tinter.parts.get(id), isolated && id !== current);
    stage.studio?.invalidateShadows();
    paint();
  }

  /** CSS pixels the interface covers on each edge right now. */
  function covered() {
    const { top, right } = sheet.getBoundingClientRect();
    // A real box only on narrow screens: at the bottom, or on the left when the screen is low.
    if (getComputedStyle(sheet).display !== 'contents')
      return right < innerWidth * 0.7
        ? { left: right, top: NAVBAR, right: 16, bottom: SLIDER }
        : { left: 12, right: 12, top: NAVBAR, bottom: innerHeight - top + SLIDER };
    if (current) {
      const { top: cardTop } = card.element.getBoundingClientRect();
      return { left: 40, right: 40, top: NAVBAR, bottom: innerHeight - cardTop + SLIDER };
    }
    const widest = Math.max(...[...names.values()].map(name => name.offsetWidth));
    return { left: widest + 72, right: widest + 72, top: NAVBAR, bottom: SLIDER + 24 };
  }

  /** The middle of each system with the bike this open. @param {number} separation */
  function centresAt(separation, centres = new Map(systems.map(id => [id, new Vector3()]))) {
    const box = new Float32Array(6);
    for (const [id, centre] of centres) {
      clusterBounds(catalog, id, separation, box);
      centre.set((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2);
    }
    return centres;
  }

  function frame() {
    if (!stage) return;
    const box = new Float32Array(6);
    if (current) clusterBounds(catalog, current, separationGoal, box);
    else boundsAt(table, separationGoal, box);
    const screen = { width: innerWidth, height: innerHeight };
    const free = freeArea(screen, covered(), current ? ROOM : 1);
    const { fov, aspect } = stage.camera;
    const view = fitBoxes([box], { fovDeg: fov, aspect, direction: VIEW_DIRECTION, free });
    orbit.fly(view);
    if (current) return;
    // The names take their sides for where the camera is going, so they do not move when it arrives.
    const there = stage.camera.clone();
    there.position.fromArray(view.position);
    there.lookAt(...view.target);
    there.updateMatrixWorld();
    lines.arrange(there, screen, centresAt(separationGoal));
  }

  if (stage) {
    section.append(separator);
    showSeparation();
    slider.addEventListener('input', () => {
      separate(Number(slider.value) / 100);
      if (!orbit.taken) frame();
    });

    const reach = new Float32Array(6);
    boundsAt(table, 1, reach);
    const size = Math.hypot(reach[3] - reach[0], reach[4] - reach[1], reach[5] - reach[2]);
    orbit = createOrbitView(stage, {
      reducedMotion,
      minDistance: size * 0.15,
      maxDistance: size * 3,
      onTake: () => chip.hide(),
      onRelease: () => {
        if (current) return;
        lines.arrange(stage.camera, { width: innerWidth, height: innerHeight }, centres);
        stage.request();
      },
    });
    cleanups.push(() => orbit.dispose());
    cleanups.push(() => hero.setHidden(catalog.byIndex.keys(), false));

    const centres = centresAt(explodeFrom);
    separation = createSeparation(stage, {
      from: explodeFrom,
      reducedMotion,
      apply(value) {
        hero.setExplode(value);
        centresAt(value, centres);
      },
    });
    cleanups.push(() => separation.dispose());
    // After the camera has moved for this frame, so the lines never trail the bike.
    cleanups.push(
      stage.onBeforeRender(() => {
        if (current) return;
        stage.camera.updateMatrixWorld();
        lines.draw(stage.camera, { width: innerWidth, height: innerHeight }, centres);
      }),
    );
    cleanups.push(stage.onResize(() => frame()));
  } else card.setStatic();

  // The slider sits on top of whatever is at the bottom.
  const fitSlider = () => {
    const { bottom } = covered();
    section.style.setProperty('--covered', `${Math.max(bottom - SLIDER, 0)}px`);
  };
  const sizes = new ResizeObserver(fitSlider);
  sizes.observe(sheet);
  sizes.observe(card.element);
  cleanups.push(() => sizes.disconnect());

  function select(requested) {
    const previous = current;
    const id = requested && systems.includes(requested) ? requested : null;
    const fromNames = group.contains(document.activeElement);
    const fromCard = card.element.contains(document.activeElement) || document.activeElement === back;
    current = id;
    pointed = lit = null;
    if (!id) isolated = false;
    if (id) card.show(id);
    card.element.hidden = back.hidden = !id;
    group.hidden = heading.hidden = Boolean(id);
    if (id) section.dataset.system = id;
    else delete section.dataset.system;
    fitSlider();
    // What was focused is gone from the screen: move on to what replaced it.
    if (id && !previous && fromNames) card.title.focus({ preventScroll: true });
    if (!id && previous && (fromCard || document.activeElement === document.body))
      names.get(previous)?.focus({ preventScroll: true });
    if (!stage) return;
    showIsolation();
    separate(!id ? OPEN.overview : isolated ? OPEN.isolated : OPEN.system);
    lines.measure();
    frame();
  }

  const onKey = event => {
    if (event.key === 'Escape' && current) close();
  };
  window.addEventListener('keydown', onKey);
  cleanups.push(() => window.removeEventListener('keydown', onKey));

  // A click (not a drag) on a part selects its system.
  if (stage) {
    const canvas = stage.renderer.domElement;
    let down = null;
    const onDown = event => (down = { x: event.clientX, y: event.clientY });
    const onUp = event => {
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) return;
      const id = chip.pickAt(event.clientX, event.clientY);
      const system = id && catalog.byId.get(id)?.system;
      if (system && system !== current) open(system);
      if (event.pointerType === 'touch') chip.showAt(event.clientX, event.clientY);
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    cleanups.push(() => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
    });
  }

  select(route.system);

  return {
    select: next => select(next.system),
    dispose() {
      navbar.setForced(false);
      chip.hide();
      cleanups.forEach(cleanup => cleanup());
      if (previousAct == null) delete root.dataset.act;
      else root.dataset.act = previousAct;
      restoreHero?.();
    },
  };
}
