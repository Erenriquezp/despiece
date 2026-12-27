// Act 4 — the finished bike on its turntable (missions and showroom design §7): a slow orbit,
// «Arrancar», photo mode and the summary of what the visitor has built. Works with nothing done.
import { Vector3 } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { formatRoute } from '../../domain/router.js';
import { TURNTABLE_RADIUS, createTurntable } from '../../engine/stage/turntable.js';
import { createSoundToggle } from '../audio/sound-toggle.js';
import { SILENCE } from '../audio/sound.js';
import { linksPerSecond } from '../missions/chain.js';
import { loadChainLinks } from '../missions/chain-links.js';
import { button, element } from '../missions/dom.js';
import { animate, assembleHero } from '../missions/hand-over.js';
import { PINION_SPEED, SPIN_AXIS, centreOf, createHeroDrive } from './hero-drive.js';
import { copyText } from './copy-text.js';
import { canSharePhoto, downloadPhoto, sharePhoto } from './photo.js';
import { createSummary } from './summary.js';
import { PHOTO_VIEWS, createViews } from './views.js';

const ORBIT_SPEED = (2 * Math.PI) / 44; // one turn in 44 seconds
const FLIGHT_HALF_LIFE = 0.28;
const ARRIVED = 1e-3; // metres
const RISE = { from: 0.09, ms: 750 }; // the platform comes up under the bike
const WHEELS = ['p-182', 'p-185'];
const STAND = 'p-317'; // the tip of the stand
const DRIVE_LABEL = { stopped: 'Arrancar', loading: 'Preparando…', running: 'Parar', stopping: 'Arrancar' };

/** While the 3D loads, and instead of it: the poster behind already shows the finished bike. */
function staticCard() {
  const card = element('article', 'mission-static showroom-static glass');
  const back = element('a', 'pill glass', 'Volver a Armar');
  back.href = '/taller';
  back.dataset.route = '/taller';
  card.append(
    element('p', 'mission-loading', 'Preparando la vitrina…'),
    element('p', 'mission-nogl', 'La vitrina necesita 3D, que tu navegador no ha podido iniciar.'),
    back,
  );
  return card;
}

/** Platform for this bike: rollers under both wheels, a pad under the stand. */
function platformFor(catalog) {
  const part = id => catalog.byId.get(id);
  const stand = centreOf(part(STAND));
  return createTurntable({
    axis: SPIN_AXIS,
    wheels: WHEELS.map(id => {
      const { bounds } = part(id);
      return { center: new Vector3(...centreOf(part(id))), radius: (bounds[3] - bounds[0]) / 2 };
    }),
    prop: new Vector3(stand[0], part(STAND).bounds[1], stand[2]),
  });
}

/**
 * @param {object} context  see pages/experience.js
 * @param {{ act: 'showroom', share?: string }} route  share: open on the view behind that link, alone
 * @param {{ signal: AbortSignal }} options
 */
export async function mountShowroom(context, route, { signal }) {
  if (signal.aborted) return null;
  const { stage, hero, catalog, navbar, reducedMotion, storage, online, sound = SILENCE, explodeFrom = 0 } = context;
  const root = document.documentElement;
  const previousAct = root.dataset.act;
  root.dataset.act = 'showroom';
  navbar.setForced(!route.share);
  window.scrollTo({ top: 0, behavior: 'auto' });
  const section = document.querySelector('.showroom');
  section.hidden = false;
  section.toggleAttribute('data-shared', Boolean(route.share)); // until the 3D is here (showroom.css)
  const cleanups = [
    () => {
      section.replaceChildren();
      section.hidden = true;
      section.removeAttribute('data-shared');
      navbar.setForced(false);
      if (previousAct == null) delete root.dataset.act;
      else root.dataset.act = previousAct;
    },
  ];
  const dispose = () => {
    while (cleanups.length) cleanups.pop()();
  };
  const summary = createSummary(storage, catalog.parts.length);
  const opening = route.share ? online?.openShare(route.share) : null;
  if (!stage) {
    section.replaceChildren(summary, staticCard());
    return { dispose };
  }

  if (opening && !section.childElementCount) section.replaceChildren(summary, staticCard());
  const shared = (await opening) ?? null;
  if (signal.aborted) {
    dispose();
    return null;
  }
  section.removeAttribute('data-shared');

  // Everything below changes the shared stage: dispose() puts it back (rollback contract).
  const restoreHero = context.captureHeroAppearance?.();
  cleanups.push(() => restoreHero?.());
  const turntable = platformFor(catalog);
  cleanups.push(() => turntable.dispose());
  const views = createViews(catalog, { center: turntable.center, radius: TURNTABLE_RADIUS });
  const { camera, rig } = stage;

  // Camera: the rig flies and orbits; the visitor's first drag, pinch or wheel takes it over.
  const controls = new OrbitControls(camera, stage.renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.03; // never under the platform
  controls.minDistance = 0.12;
  controls.target.fromArray(rig.current().target);
  let turning = false;
  let goal = null;
  let photoView = null; // the framing on screen while photo mode is open
  let sharedView = shared; // until the visitor takes the camera or asks for the rest
  const onControlsChange = () => stage.request();
  const onControlsStart = () => {
    controls.target.fromArray(rig.current().target);
    setTurning(false);
    goal = null;
    photoView = sharedView = null;
    refreshPresets();
    rig.release();
  };
  controls.addEventListener('change', onControlsChange);
  controls.addEventListener('start', onControlsStart);
  cleanups.push(() => {
    rig.orbit(0);
    controls.removeEventListener('change', onControlsChange);
    controls.removeEventListener('start', onControlsStart);
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control' }));
    controls.dispose();
    rig.setView({ position: camera.position.toArray(), target: rigTarget() }, { immediate: true });
  });
  const owned = () => turning || goal !== null; // by the rig
  const rigTarget = () => (owned() ? rig.current().target : controls.target.toArray());
  function fly(view) {
    const from = { position: camera.position.toArray(), target: rigTarget() };
    controls.maxDistance = Math.max(views.home(camera).distance * 1.6, view.distance * 1.5);
    goal = view;
    rig.setView(view, { from, halfLife: reducedMotion ? 0 : FLIGHT_HALF_LIFE });
    stage.request();
  }
  cleanups.push(
    stage.onFrame(() => {
      if (turning) return true;
      if (!goal) return controls.update();
      const [x, y, z] = goal.position;
      if (camera.position.distanceToSquared({ x, y, z }) < ARRIVED ** 2) {
        controls.target.fromArray(goal.target);
        goal = null;
        rig.release();
      }
      return true;
    }),
  );
  /** Back to the platform from wherever the camera is, keeping its side of the bike. */
  function flyHome() {
    const { x, z } = turntable.center;
    const side = [camera.position.x - x, camera.position.z - z];
    const length = Math.hypot(...side) || 1;
    fly(views.home(camera, [side[0] / length, 0.27, side[1] / length]));
  }

  // Controls: the bar, and photo mode's bar in its place.
  const status = element('p', 'showroom-status');
  status.setAttribute('role', 'status');
  const bar = element('div', 'showroom-bar glass');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Vitrina');
  const start = button('pill ink', DRIVE_LABEL.stopped, async () => {
    if (drive.state === 'running') return drive.stop();
    status.textContent = '';
    if (!(await drive.start())) status.textContent = 'No hemos podido arrancar la moto. Vuelve a intentarlo.';
  });
  start.dataset.autofocus = '';
  start.dataset.focusKey = 'showroom-start';
  const orbit = button('pill ghost', 'Girar', () => {
    if (turning) {
      // Stop where the camera is instead of finishing the flight.
      controls.target.fromArray(rig.current().target);
      setTurning(false);
      goal = null;
      rig.release();
    } else {
      flyHome();
      setTurning(true);
    }
  });
  const photo = button('pill ghost', 'Modo foto', () => setPhotoMode(true));
  bar.append(start);
  // Next to «Arrancar», where the bike has most to say: a visitor may not know there is sound.
  if (context.sound) {
    const toggle = createSoundToggle(context.sound, { className: 'pill ghost' });
    cleanups.push(toggle.dispose);
    bar.append(toggle.element);
  }
  bar.append(orbit, photo);

  const photoBar = element('div', 'showroom-bar photo glass');
  photoBar.setAttribute('role', 'group');
  photoBar.setAttribute('aria-label', 'Modo foto');
  photoBar.hidden = true;
  const presets = new Map(PHOTO_VIEWS.map(({ id, label }) => [id, button('', label, () => showPreset(id))]));
  const seg = element('div', 'seg');
  seg.append(...presets.values());
  const download = button('pill ink', 'Descargar foto', () =>
    takePhoto(async blob => {
      downloadPhoto(blob);
      status.textContent = 'Foto descargada.';
    }),
  );
  const share = button('pill ghost', 'Compartir', () =>
    takePhoto(async blob => {
      await sharePhoto(blob);
    }),
  );
  share.hidden = !canSharePhoto();
  let copying = false;
  const copyLink = button('pill ghost', 'Copiar enlace', async () => {
    if (copying) return;
    copying = true;
    status.textContent = '';
    const { position, target } = goal ?? { position: camera.position.toArray(), target: rigTarget() };
    const link = online
      .createShare({ position, target, aspect: camera.aspect })
      .then(id => new URL(formatRoute({ act: 'showroom', share: id }), location.origin).href);
    const copied = copyText(link);
    try {
      const address = await link;
      status.textContent = (await copied) ? 'Enlace copiado.' : `Copia este enlace: ${address}`;
    } catch (error) {
      console.warn('Share link failed:', error);
      status.textContent = 'No hemos podido crear el enlace. Vuelve a intentarlo.';
    } finally {
      copying = false;
    }
  });
  copyLink.hidden = !online;
  const leavePhoto = button('pill ghost', 'Salir', () => setPhotoMode(false));
  photoBar.append(seg, download, copyLink, share, leavePhoto);

  // Someone else's view: the bike as they saw it, and one way in.
  const sharedBar = element('div', 'showroom-bar shared glass');
  sharedBar.hidden = true;
  sharedBar.append(
    element('h1', '', 'Alguien ha compartido esta vista contigo.'),
    button('pill ink', 'Ver la moto', () => {
      showAlone(false);
      sharedView = null;
      context.settle({ act: 'showroom' });
      flyHome();
      if (!reducedMotion) setTurning(true);
      start.focus({ preventScroll: true });
    }),
  );
  section.replaceChildren(summary, bar, photoBar, sharedBar, status);
  function showAlone(on) {
    sharedBar.hidden = !on;
    bar.hidden = summary.hidden = on;
    navbar.setForced(!on);
  }
  showAlone(shared !== null);
  if (route.share && !shared) status.textContent = 'No hemos podido abrir la vista compartida.';

  function setTurning(value) {
    turning = value;
    rig.orbit(value ? ORBIT_SPEED : 0);
    orbit.textContent = value ? 'Pausar giro' : 'Girar';
    stage.request();
  }
  function refreshPresets() {
    for (const [id, preset] of presets) preset.setAttribute('aria-pressed', String(id === photoView));
  }
  function showPreset(id) {
    const { point, range, bokeh } = views.focus(id);
    stage.setFocus({ point: new Vector3(...point), range, bokeh });
    photoView = id;
    refreshPresets();
    fly(views.photo(camera, id));
  }
  function setPhotoMode(on) {
    if (photoBar.hidden === !on) return;
    photoBar.hidden = !on;
    bar.hidden = summary.hidden = on;
    navbar.setForced(!on);
    status.textContent = '';
    if (on) {
      setTurning(false);
      showPreset(PHOTO_VIEWS[0].id);
      presets.get(photoView).focus({ preventScroll: true });
    } else {
      photoView = null;
      stage.setFocus(null);
      flyHome();
      photo.focus({ preventScroll: true });
    }
  }
  async function takePhoto(use) {
    download.disabled = share.disabled = true;
    try {
      await use(await stage.capture());
    } catch (error) {
      console.warn('Photo failed:', error);
      status.textContent = 'No hemos podido guardar la foto. Vuelve a intentarlo.';
    } finally {
      download.disabled = share.disabled = false;
    }
  }
  const onKey = event => {
    if (event.key === 'Escape') setPhotoMode(false);
  };
  window.addEventListener('keydown', onKey);
  cleanups.push(() => {
    window.removeEventListener('keydown', onKey);
    stage.setFocus(null);
  });

  const voice = sound.running('showroom');
  const drive = createHeroDrive({
    stage,
    hero,
    catalog,
    turntable,
    loadLinks: loadChainLinks,
    reducedMotion,
    onChange: state => {
      start.textContent = DRIVE_LABEL[state];
      start.disabled = state === 'loading';
      section.dataset.drive = state;
    },
    onSpeed(speed) {
      if (speed) voice.update({ fraction: speed / PINION_SPEED, links: linksPerSecond(speed) });
      else voice.stop();
    },
  });
  cleanups.push(() => {
    drive.dispose();
    delete section.dataset.drive;
  });
  cleanups.push(
    stage.onResize(() => {
      if (photoView) fly(views.photo(camera, photoView));
      else if (sharedView) fly(views.shared(camera, sharedView));
      else if (owned()) flyHome();
      // A visitor who has taken the camera keeps it.
    }),
  );

  const debug = {
    get view() {
      return { position: camera.position.toArray(), target: rigTarget() };
    },
    get drive() {
      return drive.debug;
    },
    get turning() {
      return turning;
    },
    get flying() {
      return goal !== null && !turning;
    },
  };
  window.__showroom = debug;
  cleanups.push(() => {
    if (window.__showroom === debug) delete window.__showroom;
  });

  // Entry: the bike gathers, then the platform rises under it while the camera pulls back.
  fly(shared ? views.shared(camera, shared) : views.home(camera));
  await assembleHero({ stage, hero, explodeFrom, reducedMotion, signal });
  if (signal.aborted) {
    dispose();
    return null;
  }
  cleanups.push(
    stage.studio.focus({
      center: turntable.center,
      radius: TURNTABLE_RADIUS * 2.1,
      floorY: turntable.floorY,
      contact: TURNTABLE_RADIUS * 2.5,
    }),
  );
  cleanups.push(stage.addContent(turntable.group));
  await animate(
    stage,
    reducedMotion ? 0 : RISE.ms,
    t => {
      turntable.group.position.y = -RISE.from * (1 - t);
      stage.markShadowsDirty();
    },
    signal,
  );
  if (signal.aborted) {
    dispose();
    return null;
  }
  if (!reducedMotion && photoView === null && !shared && owned()) setTurning(true);
  return { dispose };
}
