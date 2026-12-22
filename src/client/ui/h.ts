// Builds page elements in one line:
//   h('button.btn.btn-primary', { onclick: start }, 'Start')
// Text always goes in as text, never as HTML, so nothing that someone types
// (or that's in the test file) can ever run as code.

type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & { style?: Record<string, string> };

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K | `${K}.${string}`,
  props?: Props | null,
  ...children: Child[]
): HTMLElementTagNameMap[K];
export function h(tag: string, props?: Props | null, ...children: Child[]): HTMLElement;
export function h(tag: string, props?: Props | null, ...children: Child[]): HTMLElement {
  const [name = 'div', ...classes] = tag.split('.');
  const node = document.createElement(name);
  if (classes.length > 0) node.className = classes.join(' ');
  setProps(node, props ?? {});
  append(node, children);
  return node;
}

export function setProps(node: Element, props: Props): void {
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value as EventListener);
    else if (key === 'style') {
      // Set through code, because our security policy blocks style="" attributes.
      for (const [name, v] of Object.entries(props.style!)) (node as HTMLElement).style.setProperty(name, v);
    } else node.setAttribute(key, value === true ? '' : String(value));
  }
}

function append(node: Element, children: Child[]): void {
  for (const child of children) {
    if (Array.isArray(child)) append(node, child);
    else if (child !== null && child !== undefined && child !== false) node.append(typeof child === 'number' ? String(child) : child);
  }
}

const SVG = 'http://www.w3.org/2000/svg';

export function svg(tag: string, props: Props = {}, ...children: Element[]): SVGElement {
  const node = document.createElementNS(SVG, tag);
  setProps(node, props);
  node.append(...children);
  return node;
}
