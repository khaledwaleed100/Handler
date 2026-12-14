import { DEFAULT_KIT, Kit } from './figure-options';

const kits = new Map<string, Kit>();

/**
 * The kit a side wears: team colours read from the theme (dark and light differ), so an avatar's
 * shirt matches the red and blue of the cards around it. The same object comes back for the same
 * colours, so a picture is only drawn once.
 */
export const sideKit = (side: 'A' | 'B' | 'bench'): Kit => {
  if (side === 'bench') return DEFAULT_KIT;
  const css = getComputedStyle(document.documentElement).getPropertyValue(side === 'A' ? '--team-a' : '--team-b').trim();
  const shirt = css || (side === 'A' ? '#c4123a' : '#1d4ed8');
  const key = `${side}|${shirt}`;
  let kit = kits.get(key);
  if (!kit) { kit = { shirt, shorts: '#f2ecdc', socks: shirt }; kits.set(key, kit); }
  return kit;
};
