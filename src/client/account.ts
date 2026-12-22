import type { User } from '../shared/types';
import { api } from './api';
import { loadClerk, rememberSignIn, wasSignedIn } from './clerk';
import { store } from './store';

// Who is using the app right now.
//   guest:  not signed in
//   new:    signed in, but hasn't chosen a name and role yet
//   ready:  has a full account

export type Account = { status: 'guest' } | { status: 'new' } | { status: 'ready'; user: User };

const GUEST: Account = { status: 'guest' };
let known: Account | null = null;

export async function getAccount(): Promise<Account> {
  if (!wasSignedIn()) return GUEST;
  if (known) return known;
  try {
    const { user } = await api.me();
    known = user ? { status: 'ready', user } : { status: 'new' };
    return known;
  } catch (error) {
    if (!wasSignedIn()) return GUEST; // the sign-in had ended
    throw error;
  }
}

export function setSignedIn(): void {
  rememberSignIn(true);
  known = null;
}

export function setUser(user: User): void {
  known = { status: 'ready', user };
}

export async function signOut(): Promise<void> {
  await (await loadClerk())?.signOut();
  rememberSignIn(false);
  known = null;
}

/** After the account is deleted: this device forgets it too. */
export function forgetAccount(): void {
  rememberSignIn(false);
  known = null;
  store.forgetAccountWork();
}

// Someone who signs in halfway through something comes back to it afterwards.
const NEXT = 'lamplit:after-sign-in';
export const returnAfterSignIn = (path: string) => sessionStorage.setItem(NEXT, path);
export function placeAfterSignIn(): string {
  const path = sessionStorage.getItem(NEXT) ?? '/';
  sessionStorage.removeItem(NEXT);
  return path;
}
