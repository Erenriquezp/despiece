// Ensamblaje final (missions design §6): the hero itself, its parts moved as seven blocks around the
// frame. No bench and no dip. The target of a move shows as a tint on the parts that receive it (the
// merged slot meshes cannot sort transparency per part) and a dotted line along the way in.
import { Box3, Color, Vector3 } from 'three/webgpu';
import { BLOCKS, blockParts, blockPath, blockPose, layoutFor } from '../../domain/final-assembly.js';
import { fitBoxes, fitView } from '../../domain/framing.js';
import { stagePalette } from '../../engine/render/stage-palette.js';
import { VIEW_DIRECTION } from '../experience/act-intro.js';
import { assembleHero } from './hand-over.js';
import { createPathDots } from './path-dots.js';

/** CSS pixels under the navbar and, on a phone, the title. The act measures what the HUD covers below. */
const COVERED_TOP = { wide: 72, tall: 172 };
const SIDE = 0.95;
const ENTRY_MARGIN = 1.6;
const PULSE_SECONDS = 0.9;
const PULSES = 3; // then the tint holds, so a waiting mission stops rendering
const HELD = 0.45;

/**
 * @param {object} context  see pages/experience.js
 * @returns {import('./bench-subject.js').MissionSubject}
 */
export function createHeroSubject(context) {
  const { stage, hero, catalog, reducedMotion } = context;
  const explodeFrom = context.heroExplode?.() ?? 0;
  const blocks = blockParts(catalog);
  const blockOf = new Map();
  const boxes = new Map();
  for (const [id, parts] of blocks) {
    const box = new Box3();
    for (const index of parts) {
      const part = catalog.byIndex[index];
      blockOf.set(part.id, id);
      box.expandByPoint(new Vector3().fromArray(part.bounds)).expandByPoint(new Vector3().fromArray(part.bounds, 3));
    }
    boxes.set(id, box);
  }
  const centres = new Map([...boxes].map(([id, box]) => [id, box.getCenter(new Vector3())]));
  const shifted = (id, offset) =>
    boxes
      .get(id)
      .clone()
      .translate(new Vector3(...offset));
  const assembled = [...boxes.values()].reduce((sum, box) => sum.union(box), new Box3());
  const flat = box => [...box.min.toArray(), ...box.max.toArray()];

  const reach = assembled.clone();
  for (const layout of ['wide', 'tall'])
    for (const [id, offset] of Object.entries(blockPose(layout, []))) reach.union(shifted(id, offset));
  hero.expandBounds(reach);

  const accent = new Color(stagePalette.motion);
  const tint = (index, amount) => hero.tints.set(index, accent.r, accent.g, accent.b, amount);
  for (let index = 0; index < catalog.byIndex.length; index++) tint(index, 0);

  let layout = layoutFor(stage.camera.aspect);
  const dots = createPathDots(stage);
  let target = null;
  let pulse = null; // seconds since the target was shown, or null at rest
  const tintTarget = amount => {
    for (const part of BLOCKS[target].mounts) tint(catalog.byId.get(part).index, amount);
  };
  const unsubscribe = stage.onFrame(dt => {
    if (pulse === null) return false;
    pulse += dt;
    if (pulse >= PULSE_SECONDS * PULSES) {
      pulse = null;
      tintTarget(HELD);
      return false;
    }
    tintTarget(0.3 + 0.3 * Math.sin((Math.PI * pulse) / PULSE_SECONDS) ** 2);
    return true;
  });

  const centreOf = (id, offset = [0, 0, 0]) =>
    centres
      .get(id)
      .clone()
      .add(new Vector3(...offset));
  const path = id => blockPath(id, layout).map(({ at, offset }) => ({ at, point: centreOf(id, offset) }));

  return {
    names: Object.keys(BLOCKS),
    bench: null,
    solid: true,
    pose: (done, active) => blockPose(layout, done, active),
    setPose(pose) {
      hero.setPose(out => {
        for (const [id, parts] of blocks) {
          const [x, y, z] = pose[id] ?? [0, 0, 0]; // the frame never moves
          for (const index of parts) {
            out[index * 4] = x;
            out[index * 4 + 1] = y;
            out[index * 4 + 2] = z;
          }
        }
      });
    },
    centreOf,
    nodeAt(raycaster) {
      const part = hero.pickPart(raycaster);
      return part ? blockOf.get(part) : null;
    },
    path,
    view(camera, moment, coveredBottom = 0) {
      const lens = { fovDeg: camera.fov, aspect: camera.aspect, direction: VIEW_DIRECTION };
      if (moment === 'entry') {
        const size = assembled.getSize(new Vector3()).length();
        return { ...fitView(flat(assembled), { ...lens, margin: ENTRY_MARGIN }), size };
      }
      // Finished, the whole bike takes the room its blocks needed.
      const waiting = moment === 'play' ? Object.entries(blockPose(layout, [])) : [];
      const shown = [assembled, ...waiting.map(([id, offset]) => shifted(id, offset))];
      const size = shown
        .reduce((sum, box) => sum.union(box), new Box3())
        .getSize(new Vector3())
        .length();
      const height = stage.renderer.domElement.clientHeight;
      const free = {
        left: -SIDE,
        right: SIDE,
        bottom: -1 + (2 * coveredBottom) / height,
        top: 1 - (2 * COVERED_TOP[layout]) / height,
      };
      return { ...fitBoxes(shown.map(flat), { ...lens, free }), size };
    },
    showTarget(move) {
      if (move === target) return;
      if (target) tintTarget(0);
      target = move;
      pulse = target && !reducedMotion ? 0 : null;
      if (target) {
        tintTarget(reducedMotion ? HELD : 0.3);
        dots.show(path(target).map(({ point }) => point));
      } else dots.hide();
      stage.request();
    },
    targetCentre: () => (target ? centreOf(target) : null),
    resize(aspect) {
      const next = layoutFor(aspect);
      if (next === layout) return false;
      layout = next;
      if (target) dots.show(path(target).map(({ point }) => point));
      return true;
    },
    // The hero is already on stage: an exploded bike just gathers before its blocks spread.
    enter: ({ signal }) => assembleHero({ stage, hero, explodeFrom, reducedMotion, signal }),
    // The act has flown the blocks home by now.
    leave: async ({ signal }) => !signal.aborted,
    dispose() {
      unsubscribe();
      dots.dispose();
    },
  };
}
