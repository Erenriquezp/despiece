// When the shell's navbar shows (experience-shell design §2): hidden at first, shown when the user
// scrolls up (intent to navigate), reaches the end of the story or moves keyboard focus into it.

/** @typedef {{ visible: boolean, lastY: number, focused: boolean, atEnd: boolean }} NavbarState */
/** @typedef {{ type: 'scroll', y: number, progress: number } | { type: 'focus' } | { type: 'blur' }} NavbarEvent */

const THRESHOLD = 8; // px; smaller movements are noise (trackpads, rubber-banding)
const STORY_END = 0.85;

/** @returns {NavbarState} */
export function initialNavbar() {
  return { visible: false, lastY: 0, focused: false, atEnd: false };
}

/**
 * @param {NavbarState} state
 * @param {NavbarEvent} event
 * @returns {NavbarState}
 */
export function nextNavbar(state, event) {
  if (event.type === 'focus') return { ...state, focused: true, visible: true };
  if (event.type === 'blur') return { ...state, focused: false, visible: state.atEnd };

  const atEnd = event.progress >= STORY_END;
  const delta = event.y - state.lastY;
  if (atEnd || state.focused) return { ...state, atEnd, visible: true, lastY: event.y };
  if (delta < -THRESHOLD) return { ...state, atEnd, visible: true, lastY: event.y };
  if (delta > THRESHOLD) return { ...state, atEnd, visible: false, lastY: event.y };
  return { ...state, atEnd };
}
