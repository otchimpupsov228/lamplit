import '../styles/charts.css';
import type { Chart } from '../../shared/types';
import { h, svg } from './h';

// Draws the charts for writing Task 1 as SVG, plus the score trend. Every chart
// also has its numbers in a table, for screen readers and for exact reading.

const colour = (i: number) => `var(--series-${i + 1})`;
const HEIGHT = 300;
const PAD = { top: 20, right: 8, bottom: 30, left: 36 };

type Draw = (width: number) => SVGElement;
type Series = Record<string, number[]>;

const label = (x: number, y: number, text: string | number, anchor = 'middle', kind = 'axis') => {
  const node = svg('text', { x, y, 'text-anchor': anchor, class: `chart-${kind}` });
  node.textContent = String(text);
  return node;
};

/** Hovering over a mark shows its exact value. */
function withTip(mark: SVGElement, text: string): SVGElement {
  mark.dataset.tip = text;
  return mark;
}

/** A round number at or above the highest value, and the step between grid lines. */
export function niceScale(highest: number): { max: number; step: number } {
  const power = 10 ** Math.floor(Math.log10(highest));
  const step = [0.1, 0.2, 0.25, 0.5, 1, 2].map((f) => f * power).find((s) => highest / s <= 5)!;
  return { max: Math.ceil(highest / step) * step, step };
}

function frame(width: number, height: number, max: number, step: number, extra = 0) {
  const y = (value: number) => height - PAD.bottom - (value / max) * (height - PAD.top - PAD.bottom);
  const marks: SVGElement[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) {
    marks.push(svg('line', { x1: PAD.left, x2: width - PAD.right, y1: y(v), y2: y(v), class: v === 0 ? 'chart-base' : 'chart-grid' }));
    marks.push(label(PAD.left - 8, y(v) + 4, Math.round(v * 100) / 100, 'end'));
  }
  const full = height + extra; // extra room under the chart, for names on two rows
  const node = svg('svg', { width, height: full, viewBox: `0 0 ${width} ${full}`, 'aria-hidden': 'true' }, ...marks);
  return { node, y };
}

const LETTER = 6.6; // about the width of one letter in a label
const ROW = 28;

/** Is some word wider than its place? Then every second name moves to a lower row. */
const needsRows = (names: string[], room: number) => names.some((name) => name.split(' ').some((word) => word.length * LETTER > room));

/** The name under a bar. Long names go over two lines, and never past the edge of the chart. */
function placeName(name: string, i: number, room: number, width: number, rows: boolean): SVGElement {
  const words = name.split(' ');
  const middle = Math.ceil(words.length / 2);
  const parts = name.length * LETTER > room && words.length > 1 ? [words.slice(0, middle), words.slice(middle)] : [words];
  const half = (Math.max(...parts.map((part) => part.join(' ').length)) * LETTER) / 2;
  const x = Math.min(PAD.left + room * (i + 0.5), width - half);
  const text = label(x, HEIGHT - 14 + (rows && i % 2 === 1 ? ROW : 0), '');
  parts.forEach((part, line) => {
    const span = svg('tspan', { x, dy: line * 13 });
    span.textContent = part.join(' ');
    text.append(span);
  });
  return text;
}

function bars(categories: string[], series: Series): Draw {
  const names = Object.keys(series);
  const { max, step } = niceScale(Math.max(...Object.values(series).flat()));
  return (width) => {
    const room = (width - PAD.left - PAD.right) / categories.length;
    const rows = needsRows(categories, room);
    const { node, y } = frame(width, HEIGHT, max, step, rows ? ROW : 0);
    const bar = Math.min(34, (room * 0.76) / names.length);
    categories.forEach((category, c) => {
      const start = PAD.left + room * (c + 0.5) - (bar * names.length) / 2;
      names.forEach((name, i) => {
        const value = series[name]![c]!;
        const x = start + bar * i + 1; // 1px each side keeps neighbours apart
        const w = bar - 2;
        const r = Math.min(4, w / 2, y(0) - y(value));
        // Rounded at the top only: a bar stands on the line.
        const path = `M${x} ${y(0)}V${y(value) + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z`;
        node.append(withTip(svg('path', { d: path, fill: colour(i) }), `${category}, ${name}: ${value}`), label(x + w / 2, y(value) - 5, value, 'middle', 'value'));
      });
      node.append(placeName(category, c, room, width, rows));
    });
    return node;
  };
}

function stacked(categories: string[], series: Series): Draw {
  const names = Object.keys(series);
  const { max, step } = niceScale(Math.max(...categories.map((_, c) => names.reduce((sum, n) => sum + series[n]![c]!, 0))));
  return (width) => {
    const room = (width - PAD.left - PAD.right) / categories.length;
    const rows = needsRows(categories, room);
    const { node, y } = frame(width, HEIGHT, max, step, rows ? ROW : 0);
    const w = Math.min(72, room * 0.6);
    categories.forEach((category, c) => {
      const x = PAD.left + room * (c + 0.5) - w / 2;
      let below = 0;
      names.forEach((name, i) => {
        const value = series[name]![c]!;
        const top = y(below + value);
        const height = y(below) - top;
        node.append(withTip(svg('rect', { x, y: top + 1, width: w, height: Math.max(1, height - 2), rx: 2, fill: colour(i) }), `${category}, ${name}: ${value}`));
        if (height >= 13) node.append(label(x + w / 2, top + height / 2 + 4, value, 'middle', 'inside'));
        below += value;
      });
      node.append(placeName(category, c, room, width, rows));
    });
    return node;
  };
}

function lines(places: string[], series: Series): Draw {
  const { max, step } = niceScale(Math.max(...Object.values(series).flat()));
  return (width) => {
    const { node, y } = frame(width, HEIGHT, max, step);
    const x = (i: number) => PAD.left + 16 + (i * (width - PAD.left - PAD.right - 32)) / (places.length - 1);
    places.forEach((place, i) => node.append(label(x(i), HEIGHT - 12, place)));
    Object.entries(series).forEach(([name, values], s) => {
      node.append(svg('polyline', { points: values.map((v, i) => `${x(i)},${y(v)}`).join(' '), stroke: colour(s), class: 'chart-line' }));
      values.forEach((v, i) => node.append(withTip(svg('circle', { cx: x(i), cy: y(v), r: 5, fill: colour(s), class: 'chart-dot' }), `${places[i]}, ${name}: ${v}`)));
    });
    return node;
  };
}

function pie(labels: string[], values: number[]): SVGElement {
  const total = values.reduce((a, b) => a + b, 0);
  const at = (share: number) => [100 + 96 * Math.sin(share * 2 * Math.PI), 100 - 96 * Math.cos(share * 2 * Math.PI)] as const;
  let start = 0;
  const slices = values.map((value, i) => {
    const end = start + value / total;
    const [x1, y1] = at(start);
    const [x2, y2] = at(end);
    start = end;
    const path = `M100 100L${x1} ${y1}A96 96 0 ${value / total > 0.5 ? 1 : 0} 1 ${x2} ${y2}z`;
    return withTip(svg('path', { d: path, fill: colour(i), class: 'chart-slice' }), `${labels[i]}: ${value}`);
  });
  return svg('svg', { viewBox: '0 0 200 200', class: 'chart-pie', 'aria-hidden': 'true' }, ...slices);
}

const swatch = (i: number) => h('span.chart-swatch', { style: { background: colour(i) } });

function table(headers: string[], rows: (string | number)[][]): HTMLElement {
  return h(
    'div.chart-table',
    { tabindex: '0', role: 'region', 'aria-label': 'Table' },
    h(
      'table',
      null,
      h('thead', null, h('tr', null, headers.map((text) => h('th', { scope: 'col' }, text)))),
      h('tbody', null, rows.map(([first, ...rest]) => h('tr', null, h('th', { scope: 'row' }, first), rest.map((cell) => h('td', null, cell))))),
    ),
  );
}

/** A drawing that is redrawn when its space changes, so the text stays readable on phones. */
function responsive(draw: Draw): HTMLElement {
  const box = h('div.chart-plot');
  let width = 0;
  new ResizeObserver(() => {
    if (box.clientWidth === 0 || box.clientWidth === width) return;
    width = box.clientWidth;
    box.replaceChildren(draw(width));
  }).observe(box);
  return box;
}

function body(chart: Chart): HTMLElement[] {
  if (chart.kind === 'table') return [table(chart.headers, chart.rows)];
  if (chart.kind === 'process') return [h('ol.chart-steps', null, chart.steps.map((step, i) => h('li', null, h('span', { 'aria-hidden': 'true' }, i + 1), step)))];
  if (chart.kind === 'pie') {
    // Each pie has its own list with the numbers, so no extra table is needed.
    return [
      h(
        'div.chart-pies',
        null,
        chart.charts.map(({ title, labels, values }) =>
          h('div', null, h('h4', null, title), pie(labels, values), h('ul.chart-key', null, labels.map((text, i) => h('li', null, swatch(i), h('span', null, text), h('strong', null, values[i]))))),
        ),
      ),
    ];
  }
  const places = chart.kind === 'line' ? chart.x : chart.categories;
  const names = Object.keys(chart.series);
  const draw = { bar: bars, stacked, line: lines }[chart.kind](places, chart.series);
  return [
    h('p.chart-unit', null, chart.ylabel),
    responsive(draw),
    h('ul.chart-legend', null, names.map((name, i) => h('li', null, swatch(i), name))),
    h('details', null, h('summary', null, 'Show the numbers as a table'), table(['', ...names], places.map((p, i) => [p, ...names.map((n) => chart.series[n]![i]!)]))),
  ];
}

/** Shows a small label next to the mouse for any mark inside that has a value. */
function addTips(figure: HTMLElement): void {
  const tip = h('div.chart-tip', { hidden: true, 'aria-hidden': 'true' });
  figure.append(tip);
  figure.addEventListener('pointermove', (e) => {
    const text = (e.target as SVGElement).dataset?.tip;
    tip.hidden = !text;
    if (!text) return;
    tip.textContent = text;
    const box = figure.getBoundingClientRect();
    const x = Math.min(e.clientX - box.left + 12, box.width - tip.offsetWidth - 8);
    tip.style.transform = `translate(${x}px, ${e.clientY - box.top - tip.offsetHeight - 10}px)`;
  });
  figure.addEventListener('pointerleave', () => (tip.hidden = true));
}

export function chartView(chart: Chart): HTMLElement {
  const figure = h('figure.chart', null, h('figcaption', null, chart.title), body(chart));
  addTips(figure);
  return figure;
}

/** The latest scores, oldest on the left. Every dot shows its score. */
export function trendView(scores: number[], outOf: number): HTMLElement {
  const height = 120;
  const draw: Draw = (width) => {
    const x = (i: number) => 16 + (i * (width - 32)) / (scores.length - 1);
    const y = (score: number) => 26 + (1 - score / outOf) * (height - 40);
    const node = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
    node.append(svg('line', { x1: 0, x2: width, y1: y(0), y2: y(0), class: 'chart-base' }));
    node.append(svg('polyline', { points: scores.map((s, i) => `${x(i)},${y(s)}`).join(' '), stroke: 'var(--accent-text)', class: 'chart-line' }));
    scores.forEach((s, i) => node.append(svg('circle', { cx: x(i), cy: y(s), r: 5, fill: 'var(--accent-text)', class: 'chart-dot' }), label(x(i), y(s) - 11, s, 'middle', 'value')));
    return node;
  };
  return h('div', null, responsive(draw), h('p.sr-only', null, `Your scores out of ${outOf}, oldest first: ${scores.join(', ')}`));
}
