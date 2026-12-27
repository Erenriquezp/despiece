// The mission hub at /taller, «Armar» (owner's option B): the bike in grey, each part back in its own
// finish once its mission is done, and the four steps in order below. The saved progress is in the
// navbar's panel.
import { Color, Vector3 } from 'three/webgpu';
import { MISSIONS } from '@despiece/assembly-core';
import { boundsAt, clusterBounds, fitBoxes } from '../../domain/framing.js';
import { freeArea } from '../../domain/free-area.js';
import { stagePalette } from '../../engine/render/stage-palette.js';
import { VIEW_DIRECTION } from '../experience/act-intro.js';
import { formatDuration } from '../experience/format.js';
import { createOrbitView } from '../experience/orbit-view.js';
import { createSeparation } from '../experience/separation.js';
import { element } from './dom.js';
import { icon } from './icons.js';

/** `pin`: how high on its system the mission's number sits, 0…1. The last one is the whole bike. */
const STEPS = Object.freeze([
  { id: 'rueda', system: 'rueda-delantera', unit: 'pasos', pin: 0.5 },
  { id: 'transmision', system: 'transmision', unit: 'pasos', pin: 0.5 },
  { id: 'suspension', system: 'suspension-delantera', unit: 'pasos', pin: 0.8 },
  { id: 'ensamblaje', system: null, unit: 'bloques', pin: null },
]);
const DIMMED = 0.8;
const REVEAL_SECONDS = 0.9;
const NAVBAR = 72; // CSS pixels

/** Missions whose colour the visitor has already seen on the bike, during this visit to the page. */
let seen = null;

const link = (className, text, href) => {
  const node = element('a', className, text);
  node.href = href;
  node.dataset.route = href;
  return node;
};

const recordText = ({ hints, attempts, timeMs }) =>
  `. Récord: ${hints} pistas, ${attempts} intentos, ${formatDuration(timeMs)}`;

/**
 * @param {object} context  see pages/experience.js
 * @param {{ act: 'workshop' }} _route
 * @param {{ signal: AbortSignal }} options
 */
export function mountWorkshop(context, _route, { signal }) {
  if (signal.aborted) return null;
  const { stage, hero, catalog, table, navbar, savedProgress, reducedMotion, explodeFrom = 0 } = context;
  const restoreHero = context.captureHeroAppearance?.();
  const root = document.documentElement;
  const previousAct = root.dataset.act;
  root.dataset.act = 'workshop';
  navbar.setForced(true);
  window.scrollTo({ top: 0, behavior: 'auto' });
  const section = document.querySelector('.workshop');
  section.hidden = false;
  const cleanups = [];
  const pieces = system => catalog.parts.filter(part => !system || part.system === system).length;

  const heading = element('h1');
  const lead = element('p');
  const intro = element('div', 'workshop-intro');
  intro.append(heading, lead);
  const pins = element('div', 'workshop-pins');
  pins.setAttribute('aria-hidden', 'true'); // the same links as the steps below
  const steps = element('ol', 'workshop-steps glass');
  section.replaceChildren(intro, pins, steps);

  const marker = (index, completed) => {
    const node = element('span', 'step-marker', completed ? undefined : String(index + 1));
    if (completed) node.append(icon('done'));
    return node;
  };

  function render() {
    const summary = new Map(savedProgress.summary().map(entry => [entry.id, entry]));
    const next = STEPS.findIndex(({ id }) => !summary.get(id).completed);
    const finished = next < 0;
    heading.textContent = finished ? 'La moto está terminada' : 'Arma la moto';
    lead.textContent = finished ? 'Llévala a la Vitrina y arráncala.' : 'Cada parte que terminas recupera su color.';

    const items = STEPS.map(({ id, system, unit }, index) => {
      const { completed, record, step } = summary.get(id);
      const { title, moves } = MISSIONS[id];
      const isNext = index === next;
      const item = element('li', 'workshop-step');
      item.dataset.state = completed ? 'done' : isNext ? 'next' : 'pending';
      const name = element('h2');
      name.append(marker(index, completed), title);
      const state = element('p');
      if (completed) {
        state.textContent = 'Hecha';
        if (record) state.append(element('span', 'step-record', recordText(record)));
      } else if (step) state.textContent = `Vas por el paso ${step + 1} de ${moves.length}`;
      else state.textContent = `${pieces(system)} piezas, ${moves.length} ${unit}`;
      const verb = completed ? 'Repetir' : step ? 'Continuar' : 'Empezar';
      const action = link(isNext ? 'pill ink' : 'step-action', verb, `/taller/${id}`);
      action.setAttribute('aria-label', `${verb}: ${title}`);
      action.dataset.focusKey = `workshop:${id}`;
      if (isNext) action.dataset.autofocus = '';
      item.append(name, state, action);
      return item;
    });
    const goal = element('li', 'workshop-step');
    goal.dataset.state = finished ? 'next' : 'pending';
    const flag = element('span', 'step-marker');
    flag.append(icon('flag'));
    const name = element('h2');
    name.append(flag, 'Vitrina');
    const enter = link(finished ? 'pill ink' : 'step-action', 'Ver la moto', '/showroom');
    enter.setAttribute('aria-label', 'Ver la moto: Vitrina');
    enter.dataset.focusKey = 'workshop:vitrina';
    if (finished) enter.dataset.autofocus = '';
    goal.append(name, element('p', '', 'La moto terminada'), enter);
    steps.replaceChildren(...items, goal);

    pins.replaceChildren(
      ...STEPS.slice(0, -1).map(({ id }, index) => {
        const { completed } = summary.get(id);
        const pin = link('workshop-pin', '', `/taller/${id}`);
        pin.tabIndex = -1;
        pin.dataset.state = completed ? 'done' : index === next ? 'next' : 'pending';
        pin.append(marker(index, completed));
        return pin;
      }),
    );
    return new Set(STEPS.filter(({ id }) => summary.get(id).completed).map(({ id }) => id));
  }

  let paint = () => {};
  let frameNow = () => {};
  if (stage) {
    const grey = new Color(stagePalette.cycMid);
    /** @param {Set<string>} missions @returns {Set<string>} the systems those missions give back */
    const systemsOf = missions =>
      missions.has('ensamblaje')
        ? new Set(catalog.parts.map(part => part.system))
        : new Set(STEPS.filter(({ id }) => missions.has(id)).map(({ system }) => system));
    let revealing = null; // the systems coming back to their finish, and for how long
    const tint = (done, fresh, amount) => {
      for (const { index, system } of catalog.parts)
        hero.tints.set(
          index,
          grey.r,
          grey.g,
          grey.b,
          fresh.has(system) ? DIMMED * (1 - amount) : done.has(system) ? 0 : DIMMED,
        );
    };
    paint = missions => {
      const done = systemsOf(missions);
      const before = systemsOf(seen ?? missions);
      const fresh = new Set([...done].filter(system => !before.has(system)));
      seen = missions;
      revealing = fresh.size && !reducedMotion ? { done, fresh, time: 0 } : null;
      tint(done, fresh, revealing ? 0 : 1);
      stage.request();
    };
    cleanups.push(
      stage.onFrame(dt => {
        if (!revealing) return false;
        revealing.time += dt;
        const { done, fresh, time } = revealing;
        tint(done, fresh, Math.min(time / REVEAL_SECONDS, 1));
        if (time >= REVEAL_SECONDS) revealing = null;
        return true;
      }),
    );

    const separation = createSeparation(stage, {
      from: explodeFrom,
      reducedMotion,
      apply: value => hero.setExplode(value),
    });
    cleanups.push(() => separation.dispose());
    separation.to(0);

    const bike = new Float32Array(6);
    boundsAt(table, 0, bike);
    const size = Math.hypot(bike[3] - bike[0], bike[4] - bike[1], bike[5] - bike[2]);
    const orbit = createOrbitView(stage, { reducedMotion, minDistance: size * 0.5, maxDistance: size * 4 });
    cleanups.push(() => orbit.dispose());
    const frame = () => {
      const { top, right } = steps.getBoundingClientRect();
      const beside = right < innerWidth * 0.7; // the steps go on the left when the screen is low
      const stacked = !beside && intro.offsetWidth > innerWidth * 0.7; // a phone: the bike goes below the title
      const edges = beside
        ? { left: right + 16, right: 16, top: NAVBAR, bottom: 16 }
        : {
            left: 24,
            right: 24,
            top: stacked ? intro.getBoundingClientRect().bottom + 8 : NAVBAR,
            bottom: innerHeight - top + 16,
          };
      const free = freeArea({ width: innerWidth, height: innerHeight }, edges);
      const { fov, aspect } = stage.camera;
      orbit.fly(fitBoxes([bike], { fovDeg: fov, aspect, direction: VIEW_DIRECTION, free }));
    };
    cleanups.push(stage.onResize(frame));
    frameNow = frame;

    const anchors = STEPS.slice(0, -1).map(({ system, pin }) => {
      const box = new Float32Array(6);
      clusterBounds(catalog, system, 0, box);
      return new Vector3((box[0] + box[3]) / 2, box[1] + (box[4] - box[1]) * pin, (box[2] + box[5]) / 2);
    });
    const projected = new Vector3();
    cleanups.push(
      stage.onBeforeRender(() => {
        stage.camera.updateMatrixWorld();
        anchors.forEach((anchor, index) => {
          projected.copy(anchor).project(stage.camera);
          const x = ((projected.x + 1) / 2) * innerWidth;
          const y = ((1 - projected.y) / 2) * innerHeight;
          const pin = pins.children[index];
          if (pin) pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
        });
      }),
    );
  } else pins.hidden = true;

  paint(render());
  frameNow(); // the steps are laid out now
  cleanups.push(savedProgress.subscribe(() => paint(render())));

  return {
    dispose() {
      while (cleanups.length) cleanups.pop()();
      section.replaceChildren();
      section.hidden = true;
      navbar.setForced(false);
      if (previousAct == null) delete root.dataset.act;
      else root.dataset.act = previousAct;
      restoreHero?.();
    },
  };
}
