// The story's chapter rail: five dots that show where you are and jump to a beat when clicked.

/**
 * @param {HTMLElement} element
 * @param {{ onJump: (index: number) => void }} options
 */
export function createProgressRail(element, { onJump }) {
  const buttons = [...element.querySelectorAll('button')];
  const handlers = buttons.map((button, index) => {
    const handler = () => onJump(index);
    button.addEventListener('click', handler);
    return handler;
  });
  let lastOpacity = -1;
  let lastActive = -1;
  return {
    update(opacity, active) {
      if (Math.abs(opacity - lastOpacity) > 0.002) {
        element.style.setProperty('--rail', opacity.toFixed(3));
        element.dataset.active = String(opacity > 0.5);
        lastOpacity = opacity;
      }
      if (active === lastActive) return;
      buttons.forEach((button, index) => {
        if (index === active) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
      lastActive = active;
    },
    dispose() {
      buttons.forEach((button, index) => button.removeEventListener('click', handlers[index]));
    },
  };
}
