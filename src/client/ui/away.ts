import '../styles/focus.css';
import { SHORTEST_MS } from '../../shared/focus';
import type { Absence, FocusState } from '../../shared/types';
import { ApiError } from '../api';
import { store } from '../store';
import { AUTOSAVE_MS } from './autosave';
import { h } from './h';
import { icon } from './icons';

interface Options {
  id: string;
  /** Null: the student didn't agree, so nothing here runs. */
  focus: FocusState | null;
  /** The server's clock. */
  now: () => number;
  send: (absences: Absence[]) => Promise<unknown>;
}

/** Sends absences that are still waiting on this device. If there's no connection, they keep waiting. */
export async function sendWaiting(id: string, send: Options['send']): Promise<void> {
  const list = store.waitingAbsences(id).slice(0, 50);
  if (list.length === 0) return;
  try {
    await send(list);
  } catch (error) {
    if (error instanceof ApiError && ['offline', 'server_error'].includes(error.code)) return;
    // The server refused them (the test is over, for example): sending again won't help.
  }
  // Something may have changed while we were sending, so only drop what was sent as it is.
  const sent = new Set(list.map((a) => JSON.stringify(a)));
  store.setWaitingAbsences(id, store.waitingAbsences(id).filter((a) => !sent.has(JSON.stringify(a))));
}

/**
 * Notes when the student leaves the test screen and comes back. Two signals
 * count as leaving: the page is hidden (another tab, a locked phone) or the
 * window lost focus (another window on top). Often both happen at once; that's
 * still one absence. It never knows what was opened instead.
 */
export function createFocusRecorder({ id, focus, now, send }: Options) {
  if (!focus) return { label: null, flush: async () => {}, leftPage: () => {}, stop: () => {} };

  let hasFocus = true;
  let leftAt: number | null = null;
  let sendSoon: ReturnType<typeof setTimeout> | undefined;
  const flush = () => sendWaiting(id, send);

  function remember(absence: Absence): void {
    store.setWaitingAbsences(id, [...store.waitingAbsences(id).filter((a) => a.leftAt !== absence.leftAt), absence]);
  }

  function leave(atOnce: boolean): void {
    if (leftAt === null) {
      leftAt = Math.round(now());
      remember({ leftAt, returnedAt: null });
    }
    clearTimeout(sendSoon);
    // A hidden page may be about to close, so that can't wait. Otherwise, skip flickers.
    if (atOnce) void flush();
    else sendSoon = setTimeout(() => void flush(), SHORTEST_MS);
  }

  function comeBack(): void {
    if (leftAt === null) return;
    clearTimeout(sendSoon);
    remember({ leftAt, returnedAt: Math.max(leftAt, Math.round(now())) });
    leftAt = null;
    void flush();
  }

  const check = () => (document.hidden || !hasFocus ? leave(document.hidden) : comeBack());
  function onBlur(): void {
    // On phones, the list of a <select> can take the focus. That isn't leaving.
    if (!document.hidden && document.activeElement?.matches('select') && window.matchMedia('(pointer: coarse)').matches) return;
    hasFocus = false;
    check();
  }
  function onFocus(): void {
    hasFocus = true;
    check();
  }

  // Closed the page earlier, or went to another page of the app? Then being here again is the return.
  const open = new Set([...focus.open, ...store.waitingAbsences(id).filter((a) => a.returnedAt === null).map((a) => a.leftAt)]);
  for (const from of open) remember({ leftAt: from, returnedAt: Math.max(from, Math.round(now())) });
  void flush();

  document.addEventListener('visibilitychange', check);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  const retry = setInterval(() => void flush(), AUTOSAVE_MS);

  return {
    /** Always on screen, so nobody forgets that it's on. */
    label: h('span.focus-on', { title: 'Records when you leave the test screen, and for how long' }, icon('eye'), h('span', null, 'Focus report on')),
    flush,
    /** The student went to another page of the app while the test was running. */
    leftPage: () => leave(true),
    stop() {
      clearInterval(retry);
      clearTimeout(sendSoon);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    },
  };
}
