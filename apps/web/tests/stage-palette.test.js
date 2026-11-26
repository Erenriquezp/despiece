import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stagePalette, backdropGradient } from '../src/engine/render/stage-palette.js';

const css = await readFile(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const cssTokens = Object.fromEntries(
  [...css.matchAll(/--([a-z-]+):\s*(#[0-9A-Fa-f]{6})/g)].map(([, name, hex]) => [
    name.replace(/-([a-z])/g, (_, c) => c.toUpperCase()),
    hex.toLowerCase(),
  ]),
);

const luminance = hex => {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('stage palette matches the CSS tokens', () => {
  for (const [key, hex] of Object.entries(stagePalette)) {
    assert.equal(cssTokens[key], hex.toLowerCase(), `--${key} differs between tokens.css and stage-palette.js`);
  }
  assert.deepEqual(stagePalette, {
    cycLight: '#E2E5E8',
    cycMid: '#D3D7DC',
    cycEdge: '#BCC2C9',
    ink: '#1D2126',
    inkSoft: '#4B525A',
    signal: '#C41E2A',
    motion: '#2F7FC1',
  });
  assert.deepEqual(backdropGradient, { centerX: 0.5, centerY: 0.36, radiusX: 1.1, radiusY: 0.85, midStop: 0.45 });
});

test('backdrop never exceeds the brightest token', () => {
  const ceiling = luminance('#E2E5E8');
  for (const key of ['cycLight', 'cycMid', 'cycEdge']) {
    assert.ok(luminance(stagePalette[key]) <= ceiling, `${key} is brighter than #E2E5E8`);
  }
});
