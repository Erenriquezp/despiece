// The names of the systems around the bike and the lines that join each one to its parts. The names are
// the system buttons themselves: this module gives them a column and a row, and draws the lines.
import { Vector3 } from 'three/webgpu';
import { calloutColumns } from '../../domain/callouts.js';

const SVG = 'http://www.w3.org/2000/svg';

/**
 * @param {HTMLElement} host
 * @param {Map<string, HTMLElement>} names  by system
 */
export function createCalloutLines(host, names) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.classList.add('callout-lines');
  svg.setAttribute('aria-hidden', 'true');
  const marks = new Map(
    [...names.keys()].map(id => {
      const line = document.createElementNS(SVG, 'line');
      const end = document.createElementNS(SVG, 'circle');
      end.setAttribute('r', '3');
      svg.append(line, end);
      return [id, { line, end }];
    }),
  );
  host.prepend(svg);
  const projected = new Vector3();
  /** Where each line leaves its name. @type {Map<string, [number, number]>} */
  let starts = new Map();

  function arrange(points) {
    const columns = calloutColumns(points);
    for (const side of ['left', 'right'])
      columns[side].forEach((id, row) => {
        const name = names.get(id);
        name.dataset.side = side;
        name.style.setProperty('--row', String(row));
      });
  }
  // Until there is a camera to look through, the reveal order fills both columns.
  arrange([...names.keys()].map((id, index) => ({ id, x: index, y: index })));

  const place = (camera, { width, height }, centres) =>
    [...centres].map(([id, centre]) => {
      projected.copy(centre).project(camera);
      return { id, x: ((projected.x + 1) / 2) * width, y: ((1 - projected.y) / 2) * height };
    });

  /** Read the names' places again, after the layout or the columns changed. */
  function measure() {
    starts = new Map(
      [...names].map(([id, name]) => {
        const { left, right, top, height } = name.getBoundingClientRect();
        return [id, [name.dataset.side === 'left' ? right + 8 : left - 8, top + height / 2]];
      }),
    );
  }

  /** @typedef {{ width: number, height: number }} Screen */
  /** @typedef {Map<string, import('three').Vector3>} Centres  of each system, in metres */
  return {
    measure,
    /** Choose the columns for a view. @param {import('three').Camera} camera @param {Screen} screen @param {Centres} centres */
    arrange(camera, screen, centres) {
      arrange(place(camera, screen, centres));
      measure();
    },
    /** @param {import('three').Camera} camera @param {Screen} screen @param {Centres} centres */
    draw(camera, screen, centres) {
      for (const { id, x, y } of place(camera, screen, centres)) {
        const { line, end } = marks.get(id);
        const [fromX, fromY] = starts.get(id) ?? [x, y];
        line.setAttribute('x1', fromX.toFixed(1));
        line.setAttribute('y1', fromY.toFixed(1));
        line.setAttribute('x2', x.toFixed(1));
        line.setAttribute('y2', y.toFixed(1));
        end.setAttribute('cx', x.toFixed(1));
        end.setAttribute('cy', y.toFixed(1));
      }
    },
  };
}
