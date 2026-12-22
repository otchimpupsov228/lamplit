import { button } from './components';
import { icon } from './icons';

// Dark is the default. The choice is remembered on this device only.
const KEY = 'lamplit:theme';

function apply(theme: string): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f1eee6' : '#0b1020');
}

export const isLight = () => document.documentElement.dataset.theme === 'light';

export function startTheme(): void {
  apply(localStorage.getItem(KEY) === 'light' ? 'light' : 'dark');
}

export function themeButton(): HTMLElement {
  const label = () => (isLight() ? 'Switch to dark theme' : 'Switch to light theme');
  const node = button(label(), {
    kind: 'ghost',
    icon: isLight() ? 'moon' : 'sun',
    iconOnly: true,
    onclick: () => {
      const theme = isLight() ? 'dark' : 'light';
      localStorage.setItem(KEY, theme);
      apply(theme);
      node.setAttribute('aria-label', label());
      node.title = label();
      node.replaceChildren(icon(isLight() ? 'moon' : 'sun'));
    },
  });
  return node;
}
