import { wasSignedIn } from '../clerk';
import { button } from './components';
import { h } from './h';
import { logo } from './icons';
import { themeButton } from './theme';

/** The frame around every page except the test screen. */
export function shell(...content: (HTMLElement | null)[]): HTMLElement {
  return h('div', null, h('header.site-header', null, logo(), h('div.header-tools', null, themeButton(), accountLink())), h('main.page', null, content), h('footer.site-foot.quiet', null, h('span', null, 'No ads and no trackers.'), h('a', { href: '/privacy' }, 'Privacy')));
}

const accountLink = () =>
  wasSignedIn() ? button('Account', { kind: 'ghost', href: '/account' }) : button('Sign in', { kind: 'ghost', href: '/sign-in' });
