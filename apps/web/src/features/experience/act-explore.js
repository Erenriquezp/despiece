// Act 2 — explore the bike by systems (experience-shell design §5). The bike stays exploded and
// tinted; choosing a system flies the camera to it, dims the rest and opens its card.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { boundsAt, clusterBounds, fitView } from '../../domain/framing.js';
import { SYSTEM_CONTENT, SYSTEM_ORDER } from '../../domain/systems-content.js';
import { VIEW_DIRECTION } from './act-intro.js';
import { createSystemTinter } from './system-tints.js';

const DIMMED = 0.75;
const FLIGHT_HALF_LIFE = 0.25;
const ARRIVED = 1e-3; // metres

/**
 * @param {object} context  see pages/experience.js
 * @param {{ system: string | null }} route
 * @param {{ signal: AbortSignal }} options
 */
export function mountExplore(context, route, { signal }) {
  if (signal.aborted) return null;
  const { stage, hero, catalog, table, navigate, navbar, chip, reducedMotion } = context;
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

  // History: opening a card from the overview pushes an entry (Back closes it); switching between
  // systems replaces it; closing goes back to the overview entry instead of stacking a new one.
  const open = id =>
    navigate({ act: 'explore', system: id }, current ? { replace: true } : { state: { fromOverview: true } });
  const close = () => {
    if (history.state?.fromOverview) history.back();
    else navigate({ act: 'explore', system: null }, { replace: true });
  };

  // Dock: one button per system (colour dot + name; colour never alone).
  const dock = document.createElement('div');
  dock.className = 'dock glass';
  dock.setAttribute('role', 'group');
  dock.setAttribute('aria-label', 'Sistemas de la moto');
  const buttons = new Map(
    systems.map(id => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.focusKey = `system:${id}`;
      const dot = document.createElement('i');
      dot.style.background = SYSTEM_CONTENT[id].color;
      button.append(dot, catalog.systems.get(id).name);
      button.addEventListener('click', () => (current === id ? close() : open(id)));
      dock.append(button);
      return [id, button];
    }),
  );

  // Card for the selected system.
  const card = document.createElement('article');
  card.className = 'system-card glass';
  card.hidden = true;
  card.setAttribute('aria-live', 'polite');
  section.replaceChildren(dock, card);
  cleanups.push(() => {
    section.replaceChildren();
    section.hidden = true;
  });

  function fillCard(id) {
    const content = SYSTEM_CONTENT[id];
    const title = document.createElement('h2');
    title.textContent = catalog.systems.get(id).name;
    const count = document.createElement('p');
    count.className = 'card-count';
    count.textContent = `${pieces(id)} piezas`;
    const summary = document.createElement('p');
    summary.textContent = content.summary;
    const actions = document.createElement('div');
    actions.className = 'card-actions';
    if (content.mission) {
      const mission = document.createElement('a');
      mission.className = 'pill ink';
      mission.dataset.focusKey = 'card-mission';
      mission.href = content.mission;
      // Shell routes switch acts in place (the hand-over); legacy pages load normally.
      if (content.mission.startsWith('/taller/')) mission.dataset.route = content.mission;
      mission.textContent = 'Entrar al taller';
      actions.append(mission);
    }
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'pill glass';
    dismiss.dataset.focusKey = 'card-close';
    dismiss.textContent = 'Cerrar';
    dismiss.addEventListener('click', close);
    actions.append(dismiss);
    card.replaceChildren(title, count, summary, actions);
  }

  // 3D: tints, camera flights and orbit controls (only with a stage).
  const tinter = hero && createSystemTinter(hero, catalog, SYSTEM_ORDER, SYSTEM_CONTENT);
  let controls = null;
  let goal = null;
  if (stage) {
    hero.setExplode(1);
    stage.studio?.invalidateShadows();
    controls = new OrbitControls(stage.camera, stage.renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    const reach = new Float32Array(6);
    boundsAt(table, 1, reach);
    const size = Math.hypot(reach[3] - reach[0], reach[4] - reach[1], reach[5] - reach[2]);
    controls.minDistance = size * 0.25;
    controls.maxDistance = size * 3;
    controls.target.fromArray(stage.rig.current().target);
    controls.addEventListener('start', () => {
      // The visitor takes the camera: start from where it really looks, even mid-flight.
      controls.target.fromArray(stage.rig.current().target);
      goal = null;
      stage.rig.release();
      chip.hide();
    });
    controls.addEventListener('change', () => stage.request());
    cleanups.push(() => {
      // three r181's OrbitControls keeps a document keyup listener while Control is held and
      // dispose() does not remove it; a synthetic keyup lets it remove itself.
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control' }));
      controls.dispose();
      // Hand the camera back to the rig exactly where the visitor left it.
      stage.rig.setView(
        { position: stage.camera.position.toArray(), target: controls.target.toArray() },
        { immediate: true },
      );
    });
    cleanups.push(
      stage.onFrame(() => {
        if (!goal) return controls.update();
        const [x, y, z] = goal.position;
        if (stage.camera.position.distanceToSquared({ x, y, z }) < ARRIVED ** 2) {
          controls.target.fromArray(goal.target);
          goal = null;
          stage.rig.release();
        }
        return true;
      }),
    );
    cleanups.push(stage.onResize(() => frameSelection()));
  }

  function frameSelection() {
    if (!stage) return;
    const box = new Float32Array(6);
    if (current) clusterBounds(catalog, current, 1, box);
    else boundsAt(table, 1, box);
    const view = fitView(box, {
      fovDeg: stage.camera.fov,
      aspect: stage.camera.aspect,
      direction: VIEW_DIRECTION,
      margin: current ? 1.35 : 1.12,
    });
    // Never let the controls clamp a fitted view on arrival (portrait phones fit from further away).
    controls.maxDistance = Math.max(controls.maxDistance, view.distance * 1.5);
    // Fly from where the camera really is: the rig's state, or the controls' if the visitor orbited.
    const from = goal
      ? stage.rig.current()
      : { position: stage.camera.position.toArray(), target: controls.target.toArray() };
    goal = view;
    stage.rig.setView(view, { from, halfLife: reducedMotion ? 0 : FLIGHT_HALF_LIFE });
    stage.request();
  }

  function select(requested) {
    const previous = current;
    const id = requested && systems.includes(requested) ? requested : null;
    current = id;
    buttons.forEach((button, key) => button.setAttribute('aria-pressed', String(key === id)));
    // On narrow screens the dock scrolls sideways: keep the chosen system in view.
    if (id) buttons.get(id).scrollIntoView?.({ inline: 'center', block: 'nearest' });
    const focusInCard = card.contains(document.activeElement);
    card.hidden = !id;
    if (id) fillCard(id);
    // Closing the card must not drop keyboard focus on the floor.
    if (!id && previous && (focusInCard || document.activeElement === document.body))
      buttons.get(previous)?.focus({ preventScroll: true });
    if (!stage) return;
    systems.forEach(key => {
      if (!id || key === id) tinter.set(key, 'system', 1);
      else tinter.set(key, 'backdrop', DIMMED);
    });
    frameSelection();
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
