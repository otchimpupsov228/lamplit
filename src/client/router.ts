import { ApiError } from './api';
import { button, loadingState, messageState } from './ui/components';
import { h } from './ui/h';
import { lessMotion } from './ui/motion';

// A small router: each address has a page function that returns what to show.

export interface Page {
  title: string;
  node: HTMLElement;
  /** Runs when the person leaves the page (stop timers, save). */
  leave?: () => void;
}

type PageLoader = (...params: string[]) => Promise<Page>;

// Pages load only when they're opened, which keeps the first visit small.
const routes: [RegExp, PageLoader][] = [
  [/^\/$/, async () => (await import('./pages/home')).startPage()],
  [/^\/tests$/, async () => (await import('./pages/home')).homePage()],
  [/^\/test\/([\w-]+)$/, async (id) => (await import('./pages/test')).testPage(id!)],
  [/^\/result\/([\w-]+)$/, async (id) => (await import('./pages/result')).resultPage(id!)],
  [/^\/writing\/([\w-]+)$/, async (id) => (await import('./pages/writing')).writingPage(id!)],
  [/^\/a\/([\w-]+)$/, async (token) => (await import('./pages/link')).linkPage(token!)],
  [/^\/assignments\/([\w-]+)$/, async (id) => (await import('./pages/dashboard')).dashboardPage(id!)],
  [/^\/assignments\/([\w-]+)\/([\w-]+)$/, async (id, work) => (await import('./pages/student-work')).studentWorkPage(id!, work!)],
  [/^\/sign-in$/, async () => (await import('./pages/sign-in')).signInPage()],
  [/^\/account$/, async () => (await import('./pages/account')).accountPage()],
  [/^\/account\/delete$/, async () => (await import('./pages/delete-account')).deleteAccountPage()],
  [/^\/privacy$/, async () => (await import('./pages/privacy')).privacyPage()],
  [/^\/design$/, async () => (await import('./pages/design')).designPage()],
];

let current: Page | null = null;
let visit = 0;

function show(page: Page): void {
  // Every page has one <main>, so the skip link and screen readers can find the content.
  const main = page.node.querySelector('main') ?? h('main', null, page.node);
  main.id = 'content';
  main.tabIndex = -1;
  const isFirst = current === null && visit === 1;
  const update = () => {
    document.getElementById('app')!.replaceChildren(main.contains(page.node) ? main : page.node);
    window.scrollTo(0, 0);
    if (isFirst) return;
    // Like a normal page load: the keyboard starts at the top, and screen readers say where you are.
    const heading = main.querySelector('h1') ?? main;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  };
  document.title = page.title === 'Lamplit' ? page.title : `${page.title} · Lamplit`;
  if (document.startViewTransition && !lessMotion()) {
    // Skipped if the tab is in the background; the page still changes.
    document.startViewTransition(update).ready.catch(() => {});
  } else update();
  current = page;
}

async function open(path: string): Promise<void> {
  const thisVisit = ++visit;
  current?.leave?.();
  current = null;
  // Only show the loading lamp if the page takes a moment; otherwise it would flash.
  const slow = setTimeout(() => document.getElementById('app')!.replaceChildren(loadingState()), 250);
  let page: Page;
  try {
    const match = routes.map(([pattern, load]) => ({ found: path.match(pattern), load })).find((r) => r.found);
    page = match ? await match.load(...match.found!.slice(1)) : notFound();
  } catch (error) {
    console.error(error);
    page = error instanceof ApiError && error.code.startsWith('sign_in') ? signInAgain() : failed(path, error);
  }
  clearTimeout(slow);
  if (thisVisit === visit) show(page);
  else page.leave?.(); // the person already went somewhere else
}

function notFound(): Page {
  const node = messageState('Nothing here', "This page doesn't exist, or the link is incomplete.", button('Go to the tests', { href: '/tests' }));
  return { title: 'Not found', node };
}

function signInAgain(): Page {
  const node = messageState('Please sign in again', 'Your sign-in has ended. Nothing you saved is lost.', button('Sign in', { href: '/sign-in' }));
  return { title: 'Sign in again', node };
}

function failed(path: string, error: unknown): Page {
  // Not an API problem? Then part of the app didn't load, for example because Lamplit
  // was updated while this tab was open. Reloading gets the new version.
  const again = () => (error instanceof ApiError ? void open(path) : location.reload());
  const retry = button('Try again', { onclick: again });
  return { title: 'Problem', node: messageState("Couldn't load this", 'Check your internet connection and try again.', retry) };
}

export function go(path: string, replace = false): void {
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  void open(path);
}

export function startRouter(): void {
  window.addEventListener('popstate', () => void open(location.pathname));
  // Links inside the app change the page without reloading it.
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest('a');
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || link.target) return;
    if (link.origin !== location.origin) return;
    e.preventDefault();
    if (link.hash) return document.querySelector<HTMLElement>(link.hash)?.focus(); // "Skip to the content"
    go(link.pathname);
  });
  void open(location.pathname);
}
