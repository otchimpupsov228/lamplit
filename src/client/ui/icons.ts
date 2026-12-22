import { h, svg } from './h';

// One icon set, drawn for this app on a 24x24 grid with the same line width.
const PATHS = {
  flag: 'M6 21V4M6 5h11l-2.5 4L17 13H6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cross: 'M7 7l10 10M17 7L7 17',
  dash: 'M6 12h12',
  help: 'M9.2 9.2a2.9 2.9 0 1 1 4.3 2.6c-.9.5-1.5 1.1-1.5 2.2M12 17.4v.1',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  eraser: 'M9 19h11M5.5 13.5l7.5-8 5.5 5.5-7.5 8H8.5l-3-3a1.7 1.7 0 0 1 0-2.5zM9.5 9.5l5.5 5.5',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  saved: 'M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.9a4.3 4.3 0 0 1-.7 8.6zM9.5 13.5l2 2 3.5-3.5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1',
  back: 'M19 12H5M11 6l-6 6 6 6',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4z',
  sort: 'M8 10l4 4 4-4',
  list: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5v.1M4.5 12v.1M4.5 17.5v.1',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGElement {
  return svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: PATHS[name] }));
}

/** The lamp from the logo. Also used, bigger, on loading and empty screens. */
export function lamp(className = ''): SVGElement {
  return svg(
    'svg',
    { viewBox: '0 0 32 32', class: className, 'aria-hidden': 'true' },
    svg('path', { d: 'M9 14a7 7 0 0 1 14 0z', fill: 'var(--accent-text)' }),
    svg('path', { d: 'M10.5 17h11L27 28H5z', fill: 'var(--beam)', class: 'lamp-light' }),
  );
}

export const logo = () => h('a.logo', { href: '/' }, lamp(), 'Lamplit');
