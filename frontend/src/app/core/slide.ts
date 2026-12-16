/** Bottom-bar tabs, left to right (an organizer has Organizer where a player has Me). */
export const TABS = ['home', 'matches', 'squad', 'vote', 'me', 'organizer'];

/**
 * Which way the next screen slides in: deeper is forward, shallower is back, and between tabs it
 * follows the bar, so picking a tab to the right slides the page in from the right. Arabic mirrors
 * this in the CSS (--vt-shift).
 */
export const slideDirection = (from: string[], to: string[]): 'forward' | 'back' => {
  if (to.length !== from.length) return to.length > from.length ? 'forward' : 'back';
  const a = TABS.indexOf(from[0]), b = TABS.indexOf(to[0]);
  return a >= 0 && b >= 0 && b < a ? 'back' : 'forward';
};
