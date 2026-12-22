import { h, svg } from './h';
import { icon, lamp, type IconName } from './icons';

// The design system's building blocks. See them all at /design.

interface ButtonOptions {
  kind?: 'primary' | 'secondary' | 'ghost';
  icon?: IconName;
  /** Shows only the icon; the label is still read by screen readers. */
  iconOnly?: boolean;
  big?: boolean;
  href?: string;
  onclick?: (event: MouseEvent) => void;
}

export function button(label: string, options: ButtonOptions = {}): HTMLElement {
  const { kind = 'primary', icon: iconName, iconOnly, big, href, onclick } = options;
  return h(
    `${href ? 'a' : 'button'}.btn.btn-${kind}${iconOnly ? '.btn-icon' : ''}${big ? '.btn-big' : ''}`,
    { type: href ? null : 'button', href, onclick, 'aria-label': iconOnly ? label : null, title: iconOnly ? label : null },
    iconName && icon(iconName),
    !iconOnly && label,
  );
}

export const backLink = (label: string, href: string) => h('a.back-link', { href }, icon('back'), label);

/** A circle that fills up. `set` moves it to a new value. */
export function progressRing(size: number, stroke: number, total: number, label: HTMLElement) {
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const circle = { cx: size / 2, cy: size / 2, r, 'stroke-width': stroke };
  const fill = svg('circle', { ...circle, class: 'ring-fill', 'stroke-dasharray': length, 'stroke-dashoffset': length });
  const node = h('div.ring', null, svg('svg', { width: size, height: size, 'aria-hidden': 'true' }, svg('circle', circle), fill), label);
  const set = (value: number) => {
    fill.style.strokeDashoffset = String(length * (1 - value / total));
    // A round line-end would still show as a dot at zero.
    fill.style.opacity = value === 0 ? '0' : '1';
  };
  set(0);
  return { node, set };
}

/** A row of buttons where exactly one is on. `show` changes it without calling onSelect. */
export function tabs(label: string, names: string[], onSelect: (index: number) => void) {
  const items = names.map((name, i) =>
    h('button.tab', { type: 'button', onclick: () => (show(i), onSelect(i)) }, name),
  );
  const show = (index: number) => items.forEach((item, i) => item.setAttribute('aria-pressed', String(i === index)));
  show(0);
  return { node: h('div.tabs', { role: 'group', 'aria-label': label }, items), show };
}

/** A dialog. Escape closes it and focus goes back to where it was (the browser does both). */
export function openModal(title: string, content: Node[], actions: (close: () => void) => HTMLElement[]): void {
  const close = () => dialog.close();
  const dialog = h(
    'dialog.modal',
    { 'aria-label': title, onclose: () => dialog.remove() },
    h('div.modal-head', null, h('h2', null, title), button('Close', { kind: 'ghost', icon: 'cross', iconOnly: true, onclick: close })),
    content,
    h('div.modal-actions', null, actions(close)),
  ) as HTMLDialogElement;
  document.body.append(dialog);
  dialog.showModal();
}

const toasts = h('div.toasts', { role: 'status' });

/** A short message that goes away by itself. */
export function toast(message: string): void {
  if (!toasts.isConnected) document.body.append(toasts);
  const node = h('div.toast', null, message);
  toasts.append(node);
  setTimeout(() => node.remove(), 4000);
}

export function messageState(title: string, text: string, action?: HTMLElement): HTMLElement {
  return h('div.state', null, lamp('state-lamp'), h('h1', { tabindex: '-1' }, title), h('p.quiet', null, text), action);
}

export function loadingState(): HTMLElement {
  return h('div.state.is-loading', { role: 'status' }, lamp('state-lamp'), h('p.quiet', null, 'Turning the lamp on…'));
}
