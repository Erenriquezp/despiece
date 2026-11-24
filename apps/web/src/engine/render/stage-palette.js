// Studio colours shared by the HTML UI (src/styles/tokens.css) and the WebGL/WebGPU stage.
// See docs/design/visual-and-render-design.md §3.1. tests/stage-palette.test.js keeps both in sync.
export const stagePalette = Object.freeze({
  cycLight: '#E2E5E8',
  cycMid: '#D3D7DC',
  cycEdge: '#BCC2C9',
  ink: '#1D2126',
  inkSoft: '#4B525A',
  signal: '#C41E2A',
  motion: '#2F7FC1',
});

// radial-gradient(110% 85% at 50% 36%, light, mid 45%, edge)
export const backdropGradient = Object.freeze({
  centerX: 0.5,
  centerY: 0.36,
  radiusX: 1.1,
  radiusY: 0.85,
  midStop: 0.45,
});
