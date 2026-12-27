// The shell's navbar: hidden at first, shown on scroll-up, at the end of the story or on keyboard
// focus (rules in domain/navbar-visibility.js). The other views force it visible, and a mission
// replaces it with its own bar.
import { initialNavbar, nextNavbar } from '../../domain/navbar-visibility.js';

/**
 * @param {HTMLElement} element
 * @param {{ getProgress: () => number }} options
 */
export function createNavbar(element, { getProgress }) {
  let state = initialNavbar();
  let forced = false;
  const render = () => {
    element.dataset.visible = String(forced || state.visible);
  };
  const onScroll = () => {
    state = nextNavbar(state, { type: 'scroll', y: window.scrollY, progress: getProgress() });
    render();
  };
  const onFocusIn = () => {
    state = nextNavbar(state, { type: 'focus' });
    render();
  };
  const onFocusOut = event => {
    if (element.contains(event.relatedTarget)) return;
    state = nextNavbar(state, { type: 'blur' });
    render();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  element.addEventListener('focusin', onFocusIn);
  element.addEventListener('focusout', onFocusOut);
  // The page may already be scrolled (a reload, or a scroll during a slow boot).
  onScroll();

  return {
    setForced(value) {
      forced = value;
      render();
    },
    /** Out of the way altogether, keyboard included: something else is in its place. */
    setReplaced(value) {
      element.hidden = value;
    },
    /** Mark the link of the current route. */
    setCurrent(pathname) {
      for (const link of element.querySelectorAll('a[data-route]')) {
        const route = link.getAttribute('data-route');
        const current = route === '/' ? pathname === '/' : pathname.startsWith(route);
        if (current && route !== '/') link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
    },
    dispose() {
      window.removeEventListener('scroll', onScroll);
      element.removeEventListener('focusin', onFocusIn);
      element.removeEventListener('focusout', onFocusOut);
    },
  };
}
