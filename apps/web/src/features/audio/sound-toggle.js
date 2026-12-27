// The «Sonido» switch. The navbar, each mission and the showroom have one; all show the same state.
import { button, element } from '../missions/dom.js';
import { icon } from '../missions/icons.js';

/**
 * @param {ReturnType<typeof import('./sound.js').createSound>} sound
 * @param {{ className: string, text?: boolean }} options text: show the word next to the icon
 */
export function createSoundToggle(sound, { className, text = true }) {
  const toggle = button(className, '', () => sound.setEnabled(!sound.enabled));
  toggle.classList.add('sound-toggle');
  if (!text) toggle.setAttribute('aria-label', 'Sonido');
  const render = enabled => {
    toggle.setAttribute('aria-pressed', String(enabled));
    toggle.replaceChildren(icon(enabled ? 'soundOn' : 'soundOff'), ...(text ? [element('span', '', 'Sonido')] : []));
  };
  render(sound.enabled);
  return { element: toggle, dispose: sound.subscribe(render) };
}
