import { h } from './h';
import { logo } from './icons';
import { themeButton } from './theme';

/** The frame around every page except the test screen. */
export function shell(...content: (HTMLElement | null)[]): HTMLElement {
  return h('div', null, h('header.site-header', null, logo(), themeButton()), h('main.page', null, content));
}
