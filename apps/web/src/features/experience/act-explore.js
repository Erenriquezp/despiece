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
 */
export function mountExplore(context, route) {
  const { stage, hero, catalog, table, navigate, navbar, chip, reducedMotion } = context;
  const root = document.documentElement;
  root.dataset.act = 'explore';
  navbar.setForced(true);
  window.scrollTo({ top: 0, behavior: 'auto' });
  const section = document.querySelector('.explore');
  section.hidden = false;
  const cleanups = [];
  const systems = SYSTEM_ORDER.filter(id => catalog.parts.some(part => part.system === id));
  const pieces = id => catalog.parts.filter(part => part.system === id).length;

  // Dock: one button per system (colour dot + name; colour never alone).
  const dock = document.createElement('div');
  dock.className = 'dock glass';
  dock.setAttribute('role', 'toolbar');
  dock.setAttribute('aria-label', 'Sistemas de la moto');
  const buttons = new Map(
    systems.map(id => {
      const button = document.createElement('button');
      button.type = 'button';
      const dot = document.createElement('i');
      dot.style.background = SYSTEM_CONTENT[id].color;
      button.append(dot, catalog.systems.get(id).name);
      button.addEventListener('click', () => navigate({ act: 'explore', system: current === id ? null : id }));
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
      mission.href = content.mission;
      mission.textContent = 'Entrar al taller';
      actions.append(mission);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'pill glass';
    close.textContent = 'Cerrar';
    close.addEventListener('click', () => navigate({ act: 'explore', system: null }));
    actions.append(close);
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
    controls.addEventListener('start', () => {
      // The visitor takes the camera: the rig lets go until the next flight.
      goal = null;
      stage.rig.release();
      chip.hide();
    });
    controls.addEventListener('change', () => stage.request());
    cleanups.push(() => {
      controls.dispose();
      stage.rig.setView(
        { position: stage.camera.position.toArray(), target: controls.target.toArray() },
        { immediate: true },
      );
    });
    cleanups.push(
      stage.onFrame(() => {
        if (goal) {
          controls.target.fromArray(goal.target);
          if (
            stage.camera.position.distanceToSquared({ x: goal.position[0], y: goal.position[1], z: goal.position[2] }) <
            ARRIVED ** 2
          ) {
            goal = null;
            stage.rig.release();
          }
          return true;
        }
        return controls.update();
      }),
    );
  }

  function flyTo(view) {
    if (!stage) return;
    goal = view;
    stage.rig.setView(view, {
      from: { position: stage.camera.position.toArray(), target: controls.target.toArray() },
      halfLife: reducedMotion ? 0 : FLIGHT_HALF_LIFE,
    });
    stage.request();
  }

  let current;
  function select(requested) {
    const id = requested && systems.includes(requested) ? requested : null;
    current = id;
    buttons.forEach((button, key) => button.setAttribute('aria-pressed', String(key === id)));
    // On narrow screens the dock scrolls sideways: keep the chosen system in view.
    if (id) buttons.get(id).scrollIntoView?.({ inline: 'center', block: 'nearest' });
    card.hidden = !id;
    if (id) fillCard(id);
    if (!stage) return;
    systems.forEach(key => {
      if (!id || key === id) tinter.set(key, 'system', 1);
      else tinter.set(key, 'backdrop', DIMMED);
    });
    const box = new Float32Array(6);
    if (id) clusterBounds(catalog, id, 1, box);
    else boundsAt(table, 1, box);
    flyTo(
      fitView(box, {
        fovDeg: stage.camera.fov,
        aspect: stage.camera.aspect,
        direction: VIEW_DIRECTION,
        margin: id ? 1.35 : 1.12,
      }),
    );
  }

  const onKey = event => {
    if (event.key === 'Escape' && current) navigate({ act: 'explore', system: null });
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
      if (system) navigate({ act: 'explore', system });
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
    select,
    dispose() {
      navbar.setForced(false);
      cleanups.forEach(cleanup => cleanup());
    },
  };
}
