// Act 3 — one mission in the shared stage (missions design §5). Driven by the mission definition
// (assembly-core) and its subject (what moves on stage): the reducer decides, this act shows it,
// saves it and animates it.
import { Raycaster, Vector2 } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  LOG_LIMIT,
  MISSIONS,
  appendToLog,
  availableMoves,
  beatsMissionRecord,
  createRunLog,
  lastRunOf,
  loadMissionRecord,
  loadMode,
  loadRun,
  loadRunLog,
  markCompleted,
  missingRequirement,
  recordOf,
  reduceRun,
  saveLastRun,
  saveMissionRecord,
  saveMode,
  saveRun,
  saveRunLog,
} from '@despiece/assembly-core';
import { rankText } from '../../domain/rank-text.js';
import { SILENCE } from '../audio/sound.js';
import { createBenchSubject } from './bench-subject.js';
import { nearestPath, projectOnPolyline, releaseOutcome } from './drag-placement.js';
import { DIP_MS, animate } from './hand-over.js';
import { createHeroSubject } from './hero-subject.js';
import { createHud } from './hud.js';
import { createMissionHead } from './mission-head.js';
import { MISSION_PRESENTATIONS } from './presentations.js';
import { createRunClock } from './run-clock.js';
import { createReward } from './rewards.js';

const PLACE_MS = 380;
const INPUT_LOCK_MS = 300; // after a placement, even an instant one: a double click places once
const SPREAD_MS = 600;
const GRAB_RADIUS = 48; // px around a part's centre that also grabs it (tyres and rims have holes)
const TAP_SLOP = 8; // px a tap on a target may travel before it counts as an orbit instead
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
  back.textContent = 'Volver a Armar';
  card.append(heading, back);
  section.replaceChildren(card);
}

function staticCard(section, presentation, def, { failed = false } = {}) {
  const card = document.createElement('article');
  card.className = 'mission-static glass';
  if (failed) card.dataset.failed = '';
  const image = document.createElement('img');
  image.src = presentation.poster;
  image.alt = presentation.posterAlt ?? `${def.title}: imagen de la misión`;
  const loading = document.createElement('p');
  loading.className = 'mission-loading';
  loading.textContent = presentation.loading ?? 'Cargando la misión…';
  const off = document.createElement('p');
  off.className = 'mission-nogl';
  off.textContent = 'Esta misión necesita 3D, que tu navegador no ha podido iniciar.';
  const failedText = document.createElement('p');
  failedText.className = 'mission-failed';
  failedText.textContent = 'No hemos podido cargar la misión. Vuelve a intentarlo en un momento.';
  const back = document.createElement('a');
  back.className = 'pill glass';
  back.href = '/taller';
  back.dataset.route = '/taller';
  back.textContent = 'Volver a Armar';
  if (failed) back.dataset.autofocus = '';
  card.append(image, loading, off, failedText, back);
  section.append(card);
}

/** The pose `t` of the way from `a` to `b` (both cover the same names). */
function mixPoses(a, b, t) {
  return Object.fromEntries(
    Object.entries(a).map(([name, from]) => [name, from.map((value, axis) => value + (b[name][axis] - value) * t)]),
  );
}

/**
 * @param {object} context  see pages/experience.js
 * @param {{ act: 'mission', mission: string }} route
 * @param {{ signal: AbortSignal }} options
 */
export async function mountMission(context, route, { signal }) {
  const { stage, navbar, reducedMotion, storage, sound = SILENCE } = context;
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
      navbar.setReplaced(false);
      if (previousAct == null) delete root.dataset.act;
      else root.dataset.act = previousAct;
    },
  ];
  let disposed = false;
  const dispose = () => {
    disposed = true;
    while (cleanups.length) cleanups.pop()();
  };

  const def = MISSIONS[id];
  const presentation = MISSION_PRESENTATIONS[id];
  if (!def || !presentation) {
    missingCard(section, 'No encontramos esa misión.');
    return { dispose };
  }
  const head = createMissionHead(def);
  head.render(loadRun(storage, def, loadMode(storage, id)));
  section.replaceChildren(head.element);
  navbar.setReplaced(true);
  if (!stage) {
    staticCard(section, presentation, def);
    return { dispose };
  }

  // Everything below changes the shared stage: dispose() puts it back (rollback contract).
  const restoreHero = context.captureHeroAppearance?.();
  cleanups.push(() => restoreHero?.());
  /** @type {import('./bench-subject.js').MissionSubject} */
  let subject;
  try {
    subject =
      presentation.subject === 'hero'
        ? createHeroSubject(context)
        : await createBenchSubject(context, { def, presentation, signal });
  } catch (error) {
    if (signal.aborted) {
      dispose();
      return null;
    }
    console.warn('Mission failed to load:', error);
    cleanups.pop()(); // the hero appearance: nothing else has touched the stage yet
    staticCard(section, presentation, def, { failed: true });
    return { dispose };
  }
  cleanups.push(() => subject.dispose());

  // Debug handle for tests and the console (read-only views of the act's state).
  const state = { phase: 'entering', busy: true, selected: null, ghostShown: false, lockedUntil: 0 };
  /** @type {{ move: string, paths: any[], path: any, grip: number[], amount: number, pointerId: number } | null} */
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
  // The moves of the Reto run, for the global record. Null when the list would be incomplete (a run
  // from before it existed, or from a backup): that run is only recorded here.
  const newLog = () => {
    const name = globalThis.crypto?.randomUUID?.();
    return name ? createRunLog(name) : null;
  };
  const logOf = reto => loadRunLog(storage, def, reto) ?? (reto.attempts + reto.hints === 0 ? newLog() : null);
  let log = run.mode === 'reto' ? logOf(run) : null;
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
    get dragging() {
      return drag !== null;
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
    nodeUnder: ([clientX, clientY]) => nodeUnder({ clientX, clientY }),
    nodeOnScreen: name => project(subject.centreOf(name)),
    ghostOnScreen: () => {
      const centre = subject.targetCentre();
      return centre && project(centre);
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
  let framed = null;
  /** @type {ReturnType<typeof createHud> | null} */
  let hud = null;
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
  /** Fly to the subject's view of a moment of the mission. */
  const frame = moment => {
    const view = subject.view(stage.camera, moment, hud?.coveredBottom());
    framed = moment;
    controls.minDistance = view.size * 0.3;
    controls.maxDistance = Math.max(view.size * 4, view.distance * 1.5);
    const from = goal
      ? stage.rig.current()
      : { position: stage.camera.position.toArray(), target: controls.target.toArray() };
    goal = view;
    controls.enabled = false;
    stage.rig.setView(view, { from, halfLife: reducedMotion ? 0 : FLIGHT_HALF_LIFE });
    stage.request();
  };
  /** Blocks around the bike while it is being built, then the whole bike. A bench keeps one view. */
  const restingMoment = () => (run.completed && subject.solid ? 'finished' : 'play');
  cleanups.push(
    stage.onResize(aspect => {
      const rearranged = subject.resize(aspect);
      if (state.phase !== 'playing') return;
      if (rearranged) {
        // The parts wait somewhere else now: a drag in progress has lost its path.
        cancelDrag();
        subject.setPose(subject.pose(run.done));
        stage.markShadowsDirty();
        refresh();
      }
      frame(restingMoment());
    }),
  );

  // Hand-over in: the bike assembles, then its parts spread to where the run left them.
  const everyMove = def.moves.map(move => move.id);
  const assembledPose = subject.pose(everyMove);
  subject.setPose(assembledPose);
  frame('entry');
  await subject.enter({ signal });
  if (signal.aborted) {
    dispose();
    return null;
  }
  await animate(
    stage,
    reducedMotion ? 0 : SPREAD_MS,
    t => {
      subject.setPose(mixPoses(assembledPose, subject.pose(run.done), t));
      stage.markShadowsDirty();
    },
    signal,
  );
  if (signal.aborted) {
    dispose();
    return null;
  }
  // The reward (wheel spin, drive bench, compression bench) and the HUD that hosts its controls.
  reward = createReward(presentation.reward, { stage, bench: subject.bench, reducedMotion, sound });
  cleanups.push(() => reward?.dispose());
  hud = createHud(
    section,
    head,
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
        sound.cue('lift');
        hud.hideDone();
        reward?.stop();
        clock.start();
        subject.setPose(subject.pose(run.done));
        stage.markShadowsDirty();
        refresh();
      },
      onReset: () => {
        if (inputLocked()) return;
        dispatch({ type: 'reset' });
        hud.hideDone();
        reward?.stop();
        clock.start();
        subject.setPose(subject.pose(run.done));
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
        if (mode === 'reto') log ??= logOf(run);
        state.selected = null;
        state.ghostShown = false;
        hud.hideDone();
        reward?.stop();
        subject.setPose(subject.pose(run.done));
        stage.markShadowsDirty();
        if (!run.completed) clock.start();
        else showDone();
        hud.say('');
        refresh();
      },
    },
    reward,
    context.sound,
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
    const target = run.completed ? null : run.mode === 'guiado' || state.ghostShown ? currentMove() : null;
    subject.showTarget(target, run.done);
    if (framed !== restingMoment()) frame(restingMoment());
  }

  function dispatch(action) {
    clock.flush();
    const before = run;
    const result = reduceRun(def, run, action);
    run = result.run;
    saveRun(storage, run);
    keepLog(before, action);
    countStep(before, action, result.outcome);
    return result.outcome;
  }

  function keepLog(before, action) {
    if (run.mode !== 'reto') return;
    if (action.type === 'reset') log = newLog();
    else if (log && run !== before) log = log.entries.length < LOG_LIMIT ? appendToLog(log, run, action) : null;
    if (log) saveRunLog(storage, id, log);
  }

  /** Anonymous counters of what happens on each step. */
  function countStep(before, action, outcome) {
    const [next] = availableMoves(def, before);
    if (action.type === 'hint' && next) context.online?.countStep(id, run.mode, next, 'hint');
    if (action.type !== 'place') return;
    const what = outcome.accepted ? 'placed' : outcome.reason;
    if (what === 'placed' || what === 'order' || what === 'target')
      context.online?.countStep(id, run.mode, action.move, what);
  }

  function showDone() {
    hud.showDone(run);
    if (run.mode !== 'reto' || !log) return;
    // A run that was already sent is not counted twice: this also asks how it compares now.
    const sent = log.id;
    context.online?.submitRun(id, log).then(result => {
      const onScreen = !disposed && run.mode === 'reto' && run.completed && log?.id === sent;
      if (onScreen) hud.showRank(rankText(result));
    });
  }

  function finish() {
    clock.stop();
    markCompleted(storage, COMPLETION_SUFFIX[id] ?? `:${id}`);
    saveLastRun(storage, id, lastRunOf(run, Date.now()));
    if (run.mode === 'reto') {
      const result = recordOf(run);
      if (beatsMissionRecord(result, record)) {
        record = result;
        saveMissionRecord(storage, id, result);
      }
    }
    context.savedProgress?.notify();
    hud.say('');
    showDone();
  }

  function afterOutcome(outcome, moveId) {
    state.lockedUntil = performance.now() + INPUT_LOCK_MS;
    if (outcome.accepted) {
      state.selected = null;
      state.ghostShown = false;
      hud.say('');
      // The blocks of the final assembly are whole sub-assemblies: they land heavier.
      sound.cue(outcome.completed ? 'done' : 'snap', { weight: presentation.subject === 'hero' ? 1 : 0.2 });
      if (outcome.completed) finish();
    } else if (outcome.reason === 'order' || outcome.reason === 'target') {
      sound.cue('reject');
      const missing = run.mode === 'guiado' ? missingRequirement(def, run, moveId) : null;
      hud.say(REJECTIONS[outcome.reason](missing && moveOf(missing).label));
    }
    refresh();
  }

  const moveOf = moveId => def.moves.find(move => move.id === moveId);
  /** Animate a move from `from` to `to` (0…1) along the path to `offer`, then resolve. */
  function animateMove(moveId, from, to, ms, offer) {
    return animate(
      stage,
      reducedMotion ? 0 : ms,
      t => {
        subject.setPose(subject.pose(run.done, { move: moveId, amount: from + (to - from) * t, offer }));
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
    subject.setPose(subject.pose(run.done));
    stage.markShadowsDirty();
    state.busy = false;
    afterOutcome(outcome, moveId);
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
    const points = subject.path(moveId, run.done, offer).map(({ at, point }) => ({ at, point: project(point) }));
    return {
      move: moveId,
      offer: offer ?? moveOf(moveId).target,
      start: points[0].point,
      end: points[points.length - 1].point,
      points,
    };
  }
  /** Name of the part of the subject under a pointer event, if any. */
  function nodeUnder(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, stage.camera);
    return subject.nodeAt(raycaster);
  }
  function grab(event) {
    const name = nodeUnder(event);
    // Tapping a target (a leg) with a part selected places that part there.
    const selected = currentMove();
    if (name && selected && moveOf(selected).offers?.includes(name)) return { target: name };
    const pending = def.moves.filter(move => !run.done.includes(move.id));
    let move = name && pending.find(candidate => candidate.parts.includes(name));
    // A solid subject's fixed or placed parts cover what is behind them: that press is an orbit.
    if (!move && !(name && subject.solid)) {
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
      afterOutcome(dispatch({ type: 'place', move: move.id }), move.id);
      return;
    }
    state.selected = move.id;
    const paths = move.offers ? move.offers.map(offer => screenPath(move.id, offer)) : [screenPath(move.id)];
    // The part keeps the point it was taken by, so pressing off its centre does not move it.
    const { start } = paths[0];
    const grip = [event.clientX - start[0], event.clientY - start[1]];
    drag = { move: move.id, paths, path: paths[0], grip, amount: 0, pointerId: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
    sound.cue('lift');
    controls.enabled = false;
    refresh();
  };
  function follow(event) {
    const point = [event.clientX - drag.grip[0], event.clientY - drag.grip[1]];
    drag.path = drag.paths[nearestPath(drag.paths, point)];
    drag.amount = projectOnPolyline(point, drag.path.points);
    subject.setPose(subject.pose(run.done, { move: drag.move, amount: drag.amount, offer: drag.path.offer }));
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
    subject.setPose(subject.pose(run.done));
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
      subject.setPose(subject.pose(run.done));
      state.busy = false;
      controls.enabled = !goal;
      afterOutcome(outcome, move);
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
    subject.setPose(subject.pose(run.done));
    stage.markShadowsDirty();
    state.phase = 'playing';
    state.busy = false;
    controls.enabled = !goal; // a drag or placement dropped by the exit never re-enabled orbit
    // A slider can still move natively (keyboard) while its input events are swallowed: apply it.
    for (const range of section.querySelectorAll('input[type="range"]'))
      range.dispatchEvent(new Event('input', { bubbles: true }));
    if (run.completed) showDone();
    else clock.start();
    refresh();
  }

  state.phase = 'playing';
  state.busy = false;
  if (run.completed) showDone();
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
      const from = subject.pose(run.done);
      await animate(
        stage,
        reducedMotion ? 0 : 300,
        t => {
          subject.setPose(mixPoses(from, assembledPose, t));
          stage.markShadowsDirty();
        },
        leaving,
      );
      if (leaving.aborted) return stay();
      const left = await subject.leave({ signal: leaving });
      if (!left) stay();
    },
    dispose,
  };
}
