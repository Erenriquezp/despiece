// Name and system of the part under the pointer, shown only once the pointer (and the page) rests:
// picking every mousemove would cost frames and distract while the story moves.
import { Raycaster, Vector2 } from 'three/webgpu';

const REST_MS = 140;

/**
 * The chip names hero parts, so it is offered only where the hero is what the visitor sees: Explore,
 * and the story while its scroll rests. Never over a mission bench or the workshop hub.
 * @param {{ act: string | null, storyAtRest: boolean }} state
 */
export function chipEnabled({ act, storyAtRest }) {
  return act === 'explore' || (act === 'intro' && storyAtRest);
}

/**
 * @param {HTMLElement} element
 * @param {{ canvas: HTMLCanvasElement, camera: import('three').Camera, hero: any, catalog: any,
 *           isEnabled: () => boolean }} options
 */
export function createPartChip(element, { canvas, camera, hero, catalog, isEnabled }) {
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  let timer = 0;

  const hide = () => {
    clearTimeout(timer);
    element.hidden = true;
  };

  /** @returns {string | null} part id under the client point */
  function pickAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return hero.pickPart(raycaster);
  }

  function show(x, y) {
    if (!isEnabled()) return hide();
    const id = pickAt(x, y);
    const part = id && catalog.byId.get(id);
    if (!part) return hide();
    const name = document.createElement('span');
    name.textContent = part.name;
    const system = document.createElement('small');
    system.textContent = catalog.systems.get(part.system)?.name ?? '';
    element.replaceChildren(name, system);
    element.style.transform = `translate(${Math.round(x + 14)}px, ${Math.round(y + 14)}px)`;
    element.hidden = false;
  }

  const onMove = event => {
    hide();
    if (event.pointerType === 'touch' || !isEnabled()) return;
    const { clientX, clientY } = event;
    timer = setTimeout(() => show(clientX, clientY), REST_MS);
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', hide);
  window.addEventListener('scroll', hide, { passive: true });

  return {
    hide,
    pickAt,
    /** Show the chip for a tap (touch has no hover). */
    showAt: show,
    dispose() {
      hide();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', hide);
      window.removeEventListener('scroll', hide);
    },
  };
}
