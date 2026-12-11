// Act 3 — one mission on its bench in the shared stage (missions design §5). Driven by the mission
// definition (assembly-core): the reducer decides, this act shows it, saves it and animates it.
import { Box3, MeshBasicNodeMaterial, Raycaster, Vector2, Vector3 } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  MISSIONS,
  availableMoves,
  beatsMissionRecord,
  loadMissionRecord,
  loadMode,
  loadRun,
  markCompleted,
  missionPose,
  recordOf,
  reduceRun,
  saveMissionRecord,
  saveMode,
  saveRun,
} from '@taller-moto/assembly-core';
import { BENCHES } from '../../domain/bench-crosswalk.js';
import { fitView } from '../../domain/framing.js';
import { SYSTEM_CONTENT, SYSTEM_ORDER } from '../../domain/systems-content.js';
import { createSystemTinter } from '../experience/system-tints.js';
import { VIEW_DIRECTION } from '../experience/act-intro.js';
import { loadBench } from './bench.js';
import { nearestPath, projectOnPath, releaseOutcome } from './drag-placement.js';
import { DIP_MS, abortable, animate, createVeil, enterBench, leaveBench } from './hand-over.js';
import { createHud } from './hud.js';
import { MISSION_PRESENTATIONS } from './presentations.js';
import { createRunClock } from './run-clock.js';
import { createReward } from './rewards.js';

const PLACE_MS = 380;
const INPUT_LOCK_MS = 300; // after a placement, even an instant one: a double click places once
const SPREAD_MS = 600;
const GRAB_RADIUS = 48; // px around a part's centre that also grabs it (tyres and rims have holes)
const TAP_SLOP = 8; // px a tap on a target may travel before it counts as an orbit instead
const DIMMED = 0.75;
const FLIGHT_HALF_LIFE = 0.25;
const ARRIVED = 1e-3;
const COMPLETION_SUFFIX = { rueda: '', transmision: ':transmision', suspension: ':suspension' };
const REJECTIONS = {
  order: next => (next ? `Todavía no: primero «${next}».` : 'Esa pieza aún no va.'),
  target: () => 'Ese no es su sitio.',
};

function missingCard(section, text) {
  const card = document.createElement('article');
  card.className = 'mission-missing glass';
  const heading = document.createElement('h2');
  heading.textContent = text;
  const back = document.createElement('a');
  back.className = 'pill ink';
  back.href = '/taller';
  back.dataset.route = '/taller';
  back.dataset.autofocus = '';
  back.textContent = 'Volver al taller';
  card.append(heading, back);
  section.replaceChildren(card);
}

function staticCard(section, presentation, def, { failed = false } = {}) {
  const card = document.createElement('article');
  card.className = 'mission-static glass';
  if (failed) card.dataset.failed = '';
  const image = document.createElement('img');
  image.src = presentation.poster;
  image.alt = `${def.title}: render del banco de la misión`;
  const loading = document.createElement('p');
  loading.className = 'mission-loading';
  loading.textContent = 'Cargando el banco…';
  const off = document.createElement('p');
  off.className = 'mission-nogl';
  off.textContent = 'Esta misión necesita 3D, que tu navegador no ha podido iniciar.';
  const failedText = document.createElement('p');
  failedText.className = 'mission-failed';
  failedText.textContent = 'No hemos podido cargar el banco. Vuelve a intentarlo en un momento.';
  const back = document.createElement('a');
  back.className = 'pill glass';
  back.href = '/taller';
  back.dataset.route = '/taller';
  back.textContent = 'Volver al taller';
  if (failed) back.dataset.autofocus = '';
  card.append(image, loading, off, failedText, back);
  section.replaceChildren(card);
}

/**
 * @param {object} context  see pages/experience.js
 * @param {{ act: 'mission', mission: string }} route
 * @param {{ signal: AbortSignal }} options
 */
export async function mountMission(context, route, { signal }) {
  const { stage, hero, catalog, navbar, reducedMotion, storage } = context;
  const id = route.mission;
  const root = document.documentElement;
  const previousAct = root.dataset.act;
  root.dataset.act = 'mission';
  navbar.setForced(true);
  window.scrollTo({ top: 0, behavior: 'auto' });
  const section = document.querySelector('.mission');
  section.hidden = false;
  const cleanups = [
    () => {
      section.replaceChildren();
      section.hidden = true;
      navbar.setForced(false);
      if (previousAct == null) delete root.dataset.act;
      else root.dataset.act = previousAct;
    },
  ];
  const dispose = () => {
    while (cleanups.length) cleanups.pop()();
  };

  const def = MISSIONS[id];
  const presentation = MISSION_PRESENTATIONS[id];
  if (!def || !presentation) {
    missingCard(section, 'No encontramos esa misión.');
    return { dispose };
  }
  if (!stage) {
    staticCard(section, presentation, def);
    return { dispose };
  }

  // Everything below changes the shared stage: dispose() puts it back (rollback contract, Task 8).
  const restoreHero = context.captureHeroAppearance?.();
  cleanups.push(() => restoreHero?.());
  const explodeFrom = context.heroExplode?.() ?? 0;
  let bench;
  try {
    // A newer navigation must not wait for a slow download; a late bench is released on arrival.
    bench = await abortable(loadBench(presentation.asset, { fit: BENCHES[id].fit, catalog }), signal, late =>
      late.dispose(),
    );
  } catch (error) {
    if (signal.aborted) {
      dispose();
      return null;
    }
    console.warn('Mission bench failed to load:', error);
    cleanups.pop()(); // the hero appearance: nothing else has touched the stage yet
    staticCard(section, presentation, def, { failed: true });
    return { dispose };
  }
  cleanups.push(() => bench.dispose());

  const lift = BENCHES[id].lift.map(partId => catalog.byId.get(partId).index);
  const tinter = createSystemTinter(hero, catalog, SYSTEM_ORDER, SYSTEM_CONTENT);
  for (const system of SYSTEM_ORDER) tinter.set(system, 'backdrop', presentation.lit.includes(system) ? 0 : DIMMED);
  let removeBench = null;
  const showBench = () => {
    hero.setHidden(lift, true);
    removeBench ??= stage.addContent(bench.root);
  };
  const hideBench = () => {
    hero.setHidden(lift, false);
    removeBench?.();
    removeBench = null;
  };
  cleanups.push(hideBench);
  const veil = createVeil();
  cleanups.push(() => veil.dispose());

  // Debug handle for tests and the console (read-only views of the act's state).
  const state = { phase: 'entering', busy: true, selected: null, ghostShown: false, lockedUntil: 0 };
  /** @type {{ move: string, paths: any[], path: any, amount: number, pointerId: number } | null} */
  let drag = null;
  /** @type {import('./rewards.js').Reward | null} */
  let reward = null;
  // Aborted when the act starts leaving: a placement still animating is dropped, never saved.
  let placing = new AbortController();
  // One guard for the HUD and the canvas: an animation, a drag in progress or the post-placement lock.
  const inputLocked = () => state.busy || drag !== null || performance.now() < state.lockedUntil;
  let run = loadRun(storage, def, loadMode(storage, id));
  // Each mode's run stays in memory for the session, so blocked storage never loses progress.
  const runs = new Map([[run.mode, run]]);
  let record = loadMissionRecord(storage, id);
  const debug = {
    get phase() {
      return state.phase;
    },
    get busy() {
      return state.busy || performance.now() < state.lockedUntil;
    },
    get run() {
      return run;
    },
    get reward() {
      return reward && { name: reward.name, running: reward.running, ...reward.debug };
    },
    handOverMs: reducedMotion ? 0 : DIP_MS,
    frames: 0,
    pathOnScreen: () => screenPath(currentMove()),
    pathsOnScreen: () => {
      const moveId = currentMove();
      const offers = def.moves.find(move => move.id === moveId)?.offers ?? [];
      return offers.map(offer => ({ offer, ...screenPath(moveId, offer) }));
    },
    partOnScreen: moveId => screenPath(moveId),
    nodeOnScreen: name => project(bench.centreOf(name)),
    ghostOnScreen: () => {
      for (const copies of ghosts.values())
        for (const { copy } of copies)
          if (copy.visible) return project(new Box3().setFromObject(copy).getCenter(new Vector3()));
      return null;
    },
  };
  window.__mission = debug;
  cleanups.push(() => {
    if (window.__mission === debug) delete window.__mission;
  });

  // Camera: the rig flies, then orbit controls take over between flights (as in Explore).
  const controls = new OrbitControls(stage.camera, stage.renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.enabled = false;
  // The stage renders on demand: orbiting or zooming once the camera has settled asks for frames.
  const onControlsChange = () => stage.request();
  controls.addEventListener('change', onControlsChange);
  let goal = null;
  cleanups.push(() => {
    controls.removeEventListener('change', onControlsChange);
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control' }));
    controls.dispose();
    stage.rig.setView(
      { position: stage.camera.position.toArray(), target: controls.target.toArray() },
      { immediate: true },
    );
  });
  cleanups.push(
    stage.onFrame(() => {
      debug.frames += 1;
      if (!goal) return controls.enabled ? controls.update() : false;
      const [x, y, z] = goal.position;
      if (stage.camera.position.distanceToSquared({ x, y, z }) < ARRIVED ** 2) {
        controls.target.fromArray(goal.target);
        goal = null;
        stage.rig.release();
        controls.enabled = true;
      }
      return true;
    }),
  );
  const frame = (box, margin) => {
    const view = fitView([...box.min.toArray(), ...box.max.toArray()], {
      fovDeg: stage.camera.fov,
      aspect: stage.camera.aspect,
      direction: VIEW_DIRECTION,
      margin,
    });
    const size = box.getSize(new Vector3()).length();
    controls.minDistance = size * 0.3;
    controls.maxDistance = Math.max(size * 4, view.distance * 1.5);
    const from = goal
      ? stage.rig.current()
      : { position: stage.camera.position.toArray(), target: controls.target.toArray() };
    goal = view;
    controls.enabled = false;
    stage.rig.setView(view, { from, halfLife: reducedMotion ? 0 : FLIGHT_HALF_LIFE });
    stage.request();
  };
  // Frame the bench with every part at its start, so the whole mission fits the screen.
  const missionBounds = () => {
    bench.setPose(missionPose(def, [], null));
    const box = bench.bounds();
    bench.setPose(missionPose(def, run.done, null));
    return box;
  };
  cleanups.push(stage.onResize(() => state.phase === 'playing' && frame(missionBounds(), 1.08)));

  // Hand-over in: the bike assembles, the rest dims, the dip swaps in the bench.
  bench.setPose(
    missionPose(
      def,
      def.moves.map(move => move.id),
      null,
    ),
  );
  const wheelBox = bench.bounds();
  frame(wheelBox, 1.6);
  await enterBench({ stage, hero, explodeFrom, reducedMotion, veil, showBench, signal });
  if (signal.aborted) {
    dispose();
    return null;
  }
  await animate(
    stage,
    reducedMotion ? 0 : SPREAD_MS,
    t => {
      const from = missionPose(
        def,
        def.moves.map(move => move.id),
        null,
      );
      const to = missionPose(def, run.done, null);
      const pose = {};
      for (const name of bench.names) {
        const a = from[name] ?? [0, 0, 0];
        const b = to[name] ?? [0, 0, 0];
        pose[name] = a.map((value, axis) => value + (b[axis] - value) * t);
      }
      bench.setPose(pose);
      stage.markShadowsDirty();
    },
    signal,
  );
  if (signal.aborted) {
    dispose();
    return null;
  }
  frame(missionBounds(), 1.08);

  // Ghost of the selected move at its target (Guiado, or Reto after a hint).
  const ghostMaterial = new MeshBasicNodeMaterial({
    color: '#2f7fc1',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const ghosts = new Map();
  for (const move of def.moves) {
    const copies = move.parts.map(name => {
      const original = bench.nodeObject(name);
      const copy = original.clone();
      copy.traverse(object => {
        if (object.isMesh) {
          object.material = ghostMaterial;
          object.castShadow = object.receiveShadow = false;
        }
      });
      copy.position.copy(original.position); // replaced on show
      copy.visible = false;
      original.parent.add(copy);
      return { copy, name };
    });
    ghosts.set(move.id, copies);
  }
  cleanups.push(() => {
    for (const copies of ghosts.values()) for (const { copy } of copies) copy.removeFromParent();
    ghostMaterial.dispose();
  });
  const assembledPose = missionPose(
    def,
    def.moves.map(move => move.id),
    null,
  );
  // The ghost stands where the move lands on this step (the wheel's parts travel on together later).
  function showGhost(moveId) {
    const landing = moveId ? missionPose(def, run.done, { move: moveId, amount: 1 }) : {};
    for (const [id2, copies] of ghosts)
      for (const { copy, name } of copies) {
        copy.visible = id2 === moveId;
        if (copy.visible) copy.position.copy(bench.restOf(name)).add(new Vector3(...(landing[name] ?? [0, 0, 0])));
      }
    stage.request();
  }

  // The reward (wheel spin, drive bench, compression bench) and the HUD that hosts its controls.
  reward = createReward(presentation.reward, { stage, bench, reducedMotion });
  cleanups.push(() => reward?.dispose());
  const hud = createHud(
    section,
    def,
    presentation,
    {
      onSelect: moveId => {
        if (inputLocked()) return;
        state.selected = moveId;
        state.ghostShown = false;
        refresh();
      },
      onPlace: target => placeWithButton(target),
      onHint: () => {
        if (inputLocked() || run.mode !== 'reto') return;
        dispatch({ type: 'hint' });
        state.selected = availableMoves(def, run)[0] ?? null;
        state.ghostShown = true;
        refresh();
      },
      onUndo: () => {
        if (inputLocked()) return;
        dispatch({ type: 'undo' });
        hud.hideDone();
        reward?.stop();
        clock.start();
        bench.setPose(missionPose(def, run.done, null));
        stage.markShadowsDirty();
        refresh();
      },
      onReset: () => {
        if (inputLocked()) return;
        dispatch({ type: 'reset' });
        hud.hideDone();
        reward?.stop();
        clock.start();
        bench.setPose(missionPose(def, run.done, null));
        stage.markShadowsDirty();
        refresh();
      },
      onMode: mode => {
        if (inputLocked() || mode === run.mode) return;
        clock.stop();
        saveMode(storage, id, mode);
        runs.set(run.mode, run);
        run = runs.get(mode) ?? loadRun(storage, def, mode);
        runs.set(mode, run);
        state.selected = null;
        state.ghostShown = false;
        hud.hideDone();
        reward?.stop();
        bench.setPose(missionPose(def, run.done, null));
        stage.markShadowsDirty();
        if (!run.completed) clock.start();
        else hud.showDone(run);
        hud.say('');
        refresh();
      },
    },
    reward,
  );
  cleanups.push(() => hud.dispose());
  const clock = createRunClock({
    now: () => performance.now(),
    isHidden: () => document.hidden,
    onTick: ms => {
      ({ run } = reduceRun(def, run, { type: 'tick', ms }));
      saveRun(storage, run);
    },
  });
  cleanups.push(() => clock.dispose());

  function currentMove() {
    return state.selected ?? (run.mode === 'guiado' || state.ghostShown ? (availableMoves(def, run)[0] ?? null) : null);
  }

  function refresh() {
    const available = availableMoves(def, run);
    if (state.selected && run.done.includes(state.selected)) state.selected = null;
    hud.render({
      run,
      selected: currentMove(),
      available,
      busy: state.busy,
      showNext: run.mode === 'guiado' || state.ghostShown,
    });
    const ghost = run.completed ? null : run.mode === 'guiado' || state.ghostShown ? currentMove() : null;
    showGhost(ghost);
  }

  function dispatch(action) {
    const result = reduceRun(def, run, action);
    run = result.run;
    saveRun(storage, run);
    return result.outcome;
  }

  function finish() {
    clock.stop();
    markCompleted(storage, COMPLETION_SUFFIX[id] ?? `:${id}`);
    if (run.mode === 'reto') {
      const result = recordOf(run);
      if (beatsMissionRecord(result, record)) {
        record = result;
        saveMissionRecord(storage, id, result);
      }
    }
    hud.say('');
    hud.showDone(run);
  }

  function afterOutcome(outcome) {
    state.lockedUntil = performance.now() + INPUT_LOCK_MS;
    if (outcome.accepted) {
      state.selected = null;
      state.ghostShown = false;
      hud.say('');
      if (outcome.completed) finish();
    } else if (outcome.reason === 'order' || outcome.reason === 'target') {
      const next = def.moves.find(move => move.id === availableMoves(def, run)[0]);
      hud.say(REJECTIONS[outcome.reason](run.mode === 'guiado' ? next?.label : null));
    }
    refresh();
  }

  const moveOf = moveId => def.moves.find(move => move.id === moveId);
  /**
   * The pose with a move `amount` of the way along its path. A move with several targets can travel
   * to any of them (suspension: either leg); only its own target is accepted.
   */
  function poseAlong(moveId, amount, offer) {
    const pose = missionPose(def, run.done, { move: moveId, amount });
    const move = moveOf(moveId);
    if (!offer || move.target === undefined || offer === move.target) return pose;
    const shift = bench.restOf(offer).sub(bench.restOf(move.target)).multiplyScalar(amount);
    for (const name of move.parts) {
      const [x, y, z] = pose[name] ?? [0, 0, 0];
      pose[name] = [x + shift.x, y + shift.y, z + shift.z];
    }
    return pose;
  }

  /** Animate a move from `from` to `to` (0…1) along the path to `offer`, then resolve. */
  function animateMove(moveId, from, to, ms, offer) {
    return animate(
      stage,
      reducedMotion ? 0 : ms,
      t => {
        bench.setPose(poseAlong(moveId, from + (to - from) * t, offer));
        stage.markShadowsDirty();
      },
      placing.signal,
    );
  }

  async function placeWithButton(target) {
    if (inputLocked() || run.completed) return;
    const moveId = currentMove();
    if (!moveId) {
      hud.say('Elige primero una pieza.');
      return;
    }
    const move = moveOf(moveId);
    state.busy = true;
    refresh();
    const fits = move.target === undefined || target === move.target;
    if (fits && availableMoves(def, run).includes(moveId)) await animateMove(moveId, 0, 1, PLACE_MS);
    if (state.phase !== 'playing') return;
    const outcome = dispatch({ type: 'place', move: moveId, ...(target === undefined ? {} : { target }) });
    bench.setPose(missionPose(def, run.done, null));
    stage.markShadowsDirty();
    state.busy = false;
    afterOutcome(outcome);
  }

  // Drag: grab a part (or near its centre), slide it along its path, release to snap or return.
  const canvas = stage.renderer.domElement;
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  function project(point) {
    const v = point.clone().project(stage.camera);
    const rect = canvas.getBoundingClientRect();
    return [rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height];
  }
  function screenPath(moveId, offer) {
    if (!moveId) return null;
    const move = moveOf(moveId);
    const name = move.parts[0];
    const startPose = poseAlong(moveId, 0, offer);
    const endPose = poseAlong(moveId, 1, offer);
    return {
      move: moveId,
      offer: offer ?? move.target,
      start: project(bench.centreOf(name, startPose[name] ?? [0, 0, 0])),
      end: project(bench.centreOf(name, endPose[name] ?? [0, 0, 0])),
    };
  }
  function grab(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, stage.camera);
    const hit = raycaster.intersectObjects(bench.meshes, false)[0];
    const name = hit && bench.nodeOf(hit.object);
    // Tapping a target (a leg) with a part selected places that part there.
    const selected = currentMove();
    if (name && selected && moveOf(selected).offers?.includes(name)) return { target: name };
    const pending = def.moves.filter(move => !run.done.includes(move.id));
    let move = name && pending.find(candidate => candidate.parts.includes(name));
    if (!move) {
      // Near the centre of a pending part (rims and tyres are rings).
      let best = GRAB_RADIUS;
      for (const candidate of pending) {
        const path = screenPath(candidate.id);
        const distance = Math.hypot(event.clientX - path.start[0], event.clientY - path.start[1]);
        if (distance < best) {
          best = distance;
          move = candidate;
        }
      }
    }
    return move ? { move } : null;
  }
  // A tap on a target places on release, so an orbit that starts on a leg (or a cancelled touch)
  // never costs an attempt; the orbit controls still see the press.
  let tap = null;
  const onDown = event => {
    if (tap && tap.pointerId !== event.pointerId) tap = null; // a second finger: a pinch, not a tap
    if (inputLocked() || run.completed || state.phase !== 'playing' || event.button > 0) return;
    const grabbed = grab(event);
    if (!grabbed) return;
    if (grabbed.target) {
      tap = { target: grabbed.target, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    const { move } = grabbed;
    if (!availableMoves(def, run).includes(move.id)) {
      // Reto: grabbing the wrong part is a wrong placement; Guiado just explains.
      afterOutcome(dispatch({ type: 'place', move: move.id }));
      return;
    }
    state.selected = move.id;
    const paths = move.offers ? move.offers.map(offer => screenPath(move.id, offer)) : [screenPath(move.id)];
    drag = { move: move.id, paths, path: paths[0], amount: 0, pointerId: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
    controls.enabled = false;
    refresh();
  };
  function follow(event) {
    const point = [event.clientX, event.clientY];
    drag.path = drag.paths[nearestPath(drag.paths, point)];
    drag.amount = projectOnPath(point, drag.path.start, drag.path.end);
    bench.setPose(poseAlong(drag.move, drag.amount, drag.path.offer));
    stage.markShadowsDirty();
  }
  const onMove = event => {
    if (tap?.pointerId === event.pointerId && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > TAP_SLOP)
      tap = null;
    if (!drag || event.pointerId !== drag.pointerId) return;
    follow(event);
  };
  function endTap(event, cancelled) {
    if (tap?.pointerId !== event.pointerId) return;
    const { target, x, y } = tap;
    tap = null;
    if (cancelled || state.phase !== 'playing' || Math.hypot(event.clientX - x, event.clientY - y) > TAP_SLOP) return;
    placeWithButton(target);
  }
  /** Drop a drag in progress without placing anything (the act is leaving). */
  function cancelDrag() {
    tap = null;
    if (!drag) return;
    if (canvas.hasPointerCapture?.(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
    drag = null;
    controls.enabled = !goal;
    bench.setPose(missionPose(def, run.done, null));
  }
  // A cancelled pointer (a system gesture, lost capture) returns the part whatever its progress.
  const release = async (event, cancelled) => {
    endTap(event, cancelled);
    if (!drag || event.pointerId !== drag.pointerId) return;
    // Score where the pointer was let go, not where the last move event left it.
    if (!cancelled) follow(event);
    const { move, amount } = drag;
    const { offer } = drag.path;
    state.busy = true;
    drag = null;
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (!cancelled && releaseOutcome(amount) === 'snap') {
      const target = moveOf(move).target === undefined ? {} : { target: offer };
      const fits = !target.target || target.target === moveOf(move).target;
      // The wrong target is refused and the part travels back from where it was let go. The
      // placement counts once the part arrives, so an exit during the flight costs nothing.
      if (fits) await animateMove(move, amount, 1, PLACE_MS * (1 - amount), offer);
      else await animateMove(move, amount, 0, PLACE_MS * amount, offer);
      if (state.phase !== 'playing') return;
      const outcome = dispatch({ type: 'place', move, ...target });
      bench.setPose(missionPose(def, run.done, null));
      state.busy = false;
      controls.enabled = !goal;
      afterOutcome(outcome);
    } else {
      await animateMove(move, amount, 0, PLACE_MS * amount, offer);
      if (state.phase !== 'playing') return;
      state.busy = false;
      controls.enabled = !goal;
      refresh();
    }
  };
  // Capture phase so a grab wins over orbit controls.
  canvas.addEventListener('pointerdown', onDown, { capture: true });
  canvas.addEventListener('pointermove', onMove);
  const onUp = event => release(event, false);
  const onCancel = event => release(event, true);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  cleanups.push(() => {
    cancelDrag();
    canvas.removeEventListener('pointerdown', onDown, { capture: true });
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
  });

  // A cancelled exit (Forward during it): back to the run as it was.
  // Reward and HUD controls do nothing while the act leaves (a cancelled exit restores them). The
  // events are swallowed rather than the controls disabled, so leaving changes no DOM state.
  const swallowWhileLeaving = event => {
    if (state.phase !== 'leaving') return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const swallowed = ['click', 'input', 'change'];
  for (const type of swallowed) section.addEventListener(type, swallowWhileLeaving, { capture: true });
  cleanups.push(() => {
    for (const type of swallowed) section.removeEventListener(type, swallowWhileLeaving, { capture: true });
  });

  function stay() {
    placing = new AbortController();
    bench.setPose(missionPose(def, run.done, null));
    stage.markShadowsDirty();
    state.phase = 'playing';
    state.busy = false;
    controls.enabled = !goal; // a drag or placement dropped by the exit never re-enabled orbit
    // A slider can still move natively (keyboard) while its input events are swallowed: apply it.
    for (const range of section.querySelectorAll('input[type="range"]'))
      range.dispatchEvent(new Event('input', { bubbles: true }));
    if (run.completed) hud.showDone(run);
    else clock.start();
    refresh();
  }

  state.phase = 'playing';
  state.busy = false;
  if (run.completed) hud.showDone(run);
  else clock.start();
  refresh();

  return {
    async leave(_next, { signal: leaving }) {
      state.phase = 'leaving';
      state.busy = true;
      placing.abort();
      cancelDrag();
      clock.stop();
      reward?.stop();
      await animate(
        stage,
        reducedMotion ? 0 : 300,
        t => {
          const from = missionPose(def, run.done, null);
          const pose = {};
          for (const name of bench.names) {
            const a = from[name] ?? [0, 0, 0];
            const b = assembledPose[name] ?? [0, 0, 0];
            pose[name] = a.map((value, axis) => value + (b[axis] - value) * t);
          }
          bench.setPose(pose);
        },
        leaving,
      );
      if (leaving.aborted) return stay();
      const left = await leaveBench({ stage, reducedMotion, veil, hideBench, showBench, signal: leaving });
      if (!left) stay();
    },
    dispose,
  };
}
