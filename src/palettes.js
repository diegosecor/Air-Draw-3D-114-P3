/**
 * Colour palettes. Every stroke element gets a colour between `a` and `b`;
 * `mode` decides how far toward `b` it goes:
 *   spark   mostly `a`, with rare bright sparks of `b` (laser dust)
 *   mix     random mix of the two (red and blue plates)
 *   height  follows the height of the point, low = `a`, high = `b` (gradient)
 */
export const PALETTES = {
  laser: { name: 'Laser', a: '#ff6a1f', b: '#ffd9a8', mode: 'spark', background: ['#000000', '#050505'] },
  synth: { name: 'Synth', a: '#ff3214', b: '#3b2bff', mode: 'mix', background: ['#24065a', '#060c3e'] },
  aurora: { name: 'Aurora', a: '#a24dff', b: '#4fc8ff', mode: 'height', background: ['#1f0750', '#05103f'] },
  ember: { name: 'Ember', a: '#ff2a55', b: '#ffc23a', mode: 'height', background: ['#1a0208', '#0b0310'] },
  mono: { name: 'Mono', a: '#9aa0b4', b: '#ffffff', mode: 'mix', background: ['#0a0a0c', '#020203'] },
};

export const PALETTE_KEYS = Object.keys(PALETTES);

/** Drawing heights mapped to the gradient (the drawing plane spans y = -5..5). */
const LOW = -5;
const HIGH = 5;

/**
 * How far from colour `a` (0) toward colour `b` (1) an element should be.
 * @param {string} mode   'spark' | 'mix' | 'height'
 * @param {number} y      world height of the element
 * @param {number} random a random number in [0, 1)
 */
export function paletteMix(mode, y, random) {
  if (mode === 'spark') return random ** 4;
  if (mode === 'height') {
    const t = (y - LOW) / (HIGH - LOW) + (random - 0.5) * 0.25;
    return Math.min(1, Math.max(0, t));
  }
  return random;
}
