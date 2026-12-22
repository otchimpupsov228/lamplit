import type { Mark } from '../shared/highlights';
import { guestCutoff } from '../shared/keep';
import type { Absence, Essay, Kind } from '../shared/types';
import type { AttemptKey, Progress } from './api';

// What this browser remembers between visits: the keys to the attempts made
// here, a backup of answers that haven't reached the server yet, and highlights.

/** A test or essay started here as a guest. (With an account, the server keeps the list.) */
export interface SavedAttempt extends AttemptKey {
  kind?: Kind; // missing in attempts saved before writing existed: those are reading
  testId: number;
  startedAt: number;
  done: boolean;
  /** The teacher's link it came from, if any. */
  link?: string;
}

export type Marks = Record<string, Mark[]>;

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback; // damaged data: act as if there was none
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full or blocked. The server still gets every autosave.
  }
}

const ATTEMPTS = 'lamplit:attempts';
const backupKey = (id: string) => `lamplit:backup:${id}`;
const awayKey = (id: string) => `lamplit:away:${id}`;
const marksKey = (id: string) => `lamplit:marks:${id}`;

export const store = {
  /** Without the ones the server has deleted by now because of their age. */
  attempts: () => read<SavedAttempt[]>(ATTEMPTS, []).filter((a) => a.startedAt >= guestCutoff(Date.now())),
  /** The key is empty for tests that belong to an account: there, being signed in is what counts. */
  keyFor: (id: string): AttemptKey => ({ id, key: store.attempts().find((a) => a.id === id)?.key ?? '' }),
  addAttempt: (a: SavedAttempt) => write(ATTEMPTS, [...store.attempts(), a]),
  finishAttempt(id: string) {
    write(ATTEMPTS, store.attempts().map((a) => (a.id === id ? { ...a, done: true } : a)));
    store.clearBackup(id);
  },

  forgetAttempts: () => localStorage.removeItem(ATTEMPTS),

  /** One guest test: its key, and everything else kept here about it. */
  forgetAttempt(id: string) {
    write(ATTEMPTS, store.attempts().filter((a) => a.id !== id));
    for (const key of [backupKey(id), awayKey(id), marksKey(id)]) localStorage.removeItem(key);
  },

  /** What's kept here about tests in an account, which is everything that isn't a guest's. */
  forgetAccountWork() {
    const guest = new Set(store.attempts().map((a) => a.id));
    for (const key of Object.keys(localStorage)) {
      const id = /^lamplit:(?:backup|away|marks):(.+)$/.exec(key)?.[1];
      if (id && !guest.has(id)) localStorage.removeItem(key);
    }
  },

  backup: <T extends Progress | Essay = Progress>(id: string) => read<T | null>(backupKey(id), null),
  setBackup: (id: string, work: Progress | Essay) => write(backupKey(id), work),
  clearBackup: (id: string) => localStorage.removeItem(backupKey(id)),

  /** Absences for the focus report that haven't reached the server yet. */
  waitingAbsences: (id: string) => read<Absence[]>(awayKey(id), []),
  setWaitingAbsences: (id: string, list: Absence[]) => (list.length > 0 ? write(awayKey(id), list) : localStorage.removeItem(awayKey(id))),

  marks: (id: string) => read<Marks>(marksKey(id), {}),
  setMarks: (id: string, marks: Marks) => write(marksKey(id), marks),

  shortcutsOn: () => read('lamplit:shortcuts', true),
  setShortcutsOn: (on: boolean) => write('lamplit:shortcuts', on),
};
