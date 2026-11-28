// Act 1 — the opening story on scroll (experience-shell design §4). Every frame derives the whole
// scene from one smoothed scroll value through the pure storyAt(); this module only applies it to
// the stage and the DOM overlays.
import { Vector3 } from 'three/webgpu';
import { BEATS, storyAt } from '../../domain/story.js';
import { boundsAt, clusterBounds, fitView } from '../../domain/framing.js';
import { separatedCount } from '../../domain/explode-path.js';
import { SYSTEM_CONTENT, SYSTEM_ORDER } from '../../domain/systems-content.js';
import { formatCount, formatMegabytes, formatThousands, labelOpacity } from './format.js';
import { createProgressRail } from './progress-rail.js';
import { createSystemTinter } from './system-tints.js';

export const VIEW_DIRECTION = Object.freeze([0.95, 0.38, 1.25]);
const ORBIT_SPEED = 0.07; // rad/s — "very slow"
const SOURCE_BYTES = 143_288_181;
const SOURCE_TRIANGLES = 3_846_449;
const LABEL_OFFSET = 74; // px from the cluster centre to its label
// Vertical place of the bike per beat, as a fraction of half the screen height: positive moves the
// bike down (text above it), negative up (text below it).
const BEAT_SHIFT = Object.freeze([0.3, -0.16, 0.14, -0.36, -0.16]);

const clamp01 = x => Math.min(Math.max(x, 0), 1);
const easeOut = x => 1 - (1 - x) ** 3;
const rotateY = ([x, y, z], angle) => [
  x * Math.cos(angle) + z * Math.sin(angle),
  y,
  -x * Math.sin(angle) + z * Math.cos(angle),
];

/**
 * @param {object} context  see pages/experience.js
 * @param {{ fromExplore?: boolean }} [options]
 */
export function mountIntro(context, { fromExplore = false } = {}) {
  const { stage, hero, catalog, progress, departures, table, facts, reducedMotion, posterMode } = context;
  const canOrbit = !reducedMotion && !posterMode;
  const root = document.documentElement;
  root.dataset.act = 'intro';
  const beats = [...document.querySelectorAll('.beat')];
  const count = document.querySelector('[data-count]');
  const fact = name => document.querySelector(`[data-fact="${name}"]`);
  const bar = document.querySelector('[data-bar]');
  const cleanups = [];
  const maxScroll = () => document.documentElement.scrollHeight - window.innerHeight;
  const scrollToProgress = p => window.scrollTo({ top: p * maxScroll(), behavior: reducedMotion ? 'auto' : 'smooth' });

  if (fromExplore) window.scrollTo({ top: maxScroll(), behavior: 'auto' });

  const rail = createProgressRail(document.querySelector('.rail'), {
    onJump: index => scrollToProgress((BEATS[index].start + BEATS[index].end) / 2),
  });
  cleanups.push(() => rail.dispose());

  const skip = document.querySelector('.skip-intro');
  const onSkip = event => {
    event.preventDefault();
    window.scrollTo({ top: maxScroll(), behavior: 'auto' });
    // Focus the first call to action once its beat is visible (hidden elements cannot take focus).
    const cta = document.querySelector('.cta a');
    const beat = cta?.closest('.beat');
    let tries = 0;
    const focusWhenVisible = () => {
      if (beat?.dataset.visible === 'true' || tries++ > 90) cta?.focus({ preventScroll: true });
      else requestAnimationFrame(focusWhenVisible);
    };
    focusWhenVisible();
  };
  skip.addEventListener('click', onSkip);
  cleanups.push(() => skip.removeEventListener('click', onSkip));

  // 3D-only state.
  const tinter = hero && createSystemTinter(hero, catalog, SYSTEM_ORDER, SYSTEM_CONTENT);
  const bounds = new Float32Array(6);
  const centres = SYSTEM_ORDER.map(id => {
    const box = new Float32Array(6);
    clusterBounds(catalog, id, 1, box);
    return new Vector3((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2);
  });
  const labels = hero ? createLabels() : null;
  const finalBytes = facts?.bytes ?? null;
  let azimuth = 0;
  let lastExplode = -1;
  let lastCount = '';
  let live = null;
  let samplingFrames = 0;
  let first = !fromExplore; // coming back from Explore glides instead of cutting
  const projected = new Vector3();
  const forward = new Vector3();
  const up = new Vector3();

  function createLabels() {
    const layer = document.querySelector('.labels');
    const svg = document.querySelector('.leaders');
    const items = SYSTEM_ORDER.map(id => {
      const label = document.createElement('div');
      label.className = 'label glass';
      const dot = document.createElement('i');
      dot.style.background = SYSTEM_CONTENT[id].color;
      const parts = catalog.parts.filter(part => part.system === id).length;
      label.append(dot, `${catalog.systems.get(id).name} · ${parts}`);
      layer.append(label);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      svg.append(line);
      return { label, line };
    });
    cleanups.push(() => items.forEach(({ label, line }) => (label.remove(), line.remove())));
    return items;
  }

  function placeLabels(tints) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    labels.forEach(({ label, line }, i) => {
      const opacity = labelOpacity(tints, i);
      label.style.opacity = opacity.toFixed(3);
      line.style.opacity = opacity.toFixed(3);
      if (opacity <= 0) return;
      projected.copy(centres[i]).project(stage.camera);
      const x = ((projected.x + 1) / 2) * width;
      const y = ((1 - projected.y) / 2) * height;
      const dx = x - width / 2;
      const dy = y - height / 2;
      const length = Math.hypot(dx, dy) || 1;
      const lx = x + (dx / length) * LABEL_OFFSET;
      const ly = y + (dy / length) * LABEL_OFFSET;
      label.style.transform = `translate(${Math.round(lx)}px, ${Math.round(ly)}px) translate(-50%, -50%)`;
      line.setAttribute('x1', x.toFixed(1));
      line.setAttribute('y1', y.toFixed(1));
      line.setAttribute('x2', lx.toFixed(1));
      line.setAttribute('y2', ly.toFixed(1));
    });
  }

  function applyDom(s) {
    beats.forEach((beat, i) => {
      const o = s.beatOpacity[i];
      beat.style.setProperty('--o', o.toFixed(3));
      beat.dataset.visible = String(o > 0.001);
    });
    rail.update(s.rail, s.beat);
    // The counter follows the story even without 3D (departure times come from the catalog).
    const text = formatCount(separatedCount(departures, s.explode));
    if (text !== lastCount) count.textContent = lastCount = text;
  }

  function applyFacts(s) {
    if (!stage || s.beat < 3) return;
    // Sample the live counters a few frames into the beat: the frame where the explode settles also
    // re-renders the static shadow map, which would double the numbers.
    if (!live) {
      samplingFrames += 1;
      if (samplingFrames < 4) return true; // keep frames coming until the sample is taken
      live = { draws: stage.renderer.info.render.drawCalls, triangles: stage.renderer.info.render.triangles };
    }
    const k = s.beat === 3 && !reducedMotion ? easeOut(clamp01(s.local / 0.35)) : 1;
    if (finalBytes) {
      fact('bytes').textContent = formatMegabytes(SOURCE_BYTES + (finalBytes - SOURCE_BYTES) * k);
      bar.style.setProperty('--bar', (1 + (finalBytes / SOURCE_BYTES - 1) * k).toFixed(4));
    }
    if (live.triangles)
      fact('triangles').textContent = formatThousands(SOURCE_TRIANGLES + (live.triangles - SOURCE_TRIANGLES) * k);
    if (live.draws) fact('draws').textContent = formatCount(live.draws * k);
  }

  function apply3d(s, dt) {
    if (s.explode !== lastExplode) {
      hero.setExplode(s.explode);
      stage.studio?.invalidateShadows();
      lastExplode = s.explode;
    }
    const tints = SYSTEM_ORDER.map((_, i) => s.systemTint(i));
    SYSTEM_ORDER.forEach((id, i) => {
      if (s.dim > 0) tinter.set(id, 'backdrop', s.dim);
      else tinter.set(id, 'system', tints[i]);
    });
    if (s.orbit && canOrbit) azimuth += ORBIT_SPEED * dt;
    boundsAt(table, s.explode, bounds);
    const view = fitView(bounds, {
      fovDeg: stage.camera.fov,
      aspect: stage.camera.aspect,
      direction: rotateY(VIEW_DIRECTION, azimuth),
    });
    // Make room for the beat's text: slide the view along the camera's up axis.
    const total = s.beatOpacity.reduce((a, b) => a + b, 0) || 1;
    // Portrait screens frame by width, leaving vertical room already: shift half as much.
    const portrait = stage.camera.aspect < 1 ? 0.5 : 1;
    const shift = (portrait * s.beatOpacity.reduce((sum, o, i) => sum + o * BEAT_SHIFT[i], 0)) / total;
    const lift = shift * view.distance * Math.tan((stage.camera.fov * Math.PI) / 360);
    stage.camera.getWorldDirection(forward);
    up.copy(stage.camera.up).addScaledVector(forward, -forward.dot(stage.camera.up)).normalize();
    for (let axis = 0; axis < 3; axis++) {
      view.target[axis] += up.getComponent(axis) * lift;
      view.position[axis] += up.getComponent(axis) * lift;
    }
    stage.rig.setView(view, { immediate: first || reducedMotion });
    first = false;
    if (s.beat === 2 || labels.some(({ label }) => label.style.opacity !== '0.000')) placeLabels(tints);
  }

  function frame(dt) {
    const moving = progress.update(dt);
    const s = storyAt(progress.value, SYSTEM_ORDER.length);
    applyDom(s);
    let sampling = false;
    if (hero) {
      apply3d(s, dt);
      sampling = applyFacts(s) === true;
    }
    return moving || sampling || (Boolean(hero) && s.orbit && canOrbit);
  }

  if (stage) {
    cleanups.push(stage.onFrame(frame));
    const onResize = () => stage.request();
    cleanups.push(stage.onResize(onResize));
  } else {
    // No 3D (no WebGPU/WebGL2, or ?nogl): the story text still plays on scroll.
    let frameId = 0;
    let last = 0;
    const loop = now => {
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60;
      last = now;
      frameId = frame(dt) ? requestAnimationFrame(loop) : 0;
    };
    const start = () => {
      if (frameId) return;
      last = 0;
      frameId = requestAnimationFrame(loop);
    };
    cleanups.push(context.onProgress(start));
    cleanups.push(() => cancelAnimationFrame(frameId));
    start();
  }

  return {
    dispose() {
      cleanups.forEach(cleanup => cleanup());
    },
  };
}
