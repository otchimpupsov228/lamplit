import type { Clerk } from '@clerk/clerk-js';
// One file of Clerk's package, served from our own site. It loads only for
// people who sign in, so guests never download it or contact Clerk.
import clerkFile from '../../node_modules/@clerk/clerk-js/dist/clerk.browser.js?url';

const KEY = 'lamplit:signed-in';

/** Has someone signed in on this device before? Only then is it worth loading Clerk. */
export const wasSignedIn = () => localStorage.getItem(KEY) !== null;
export const rememberSignIn = (on: boolean) => (on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY));

let loading: Promise<Clerk | null> | null = null;

/** Null means accounts aren't set up on this copy of the app. */
export function loadClerk(): Promise<Clerk | null> {
  loading ??= load().catch((error) => {
    loading = null; // so the next try starts again
    throw error;
  });
  return loading;
}

async function load(): Promise<Clerk | null> {
  const { clerkKey } = (await (await fetch('/api/config')).json()) as { clerkKey: string | null };
  if (!clerkKey) return null;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = clerkFile;
    script.setAttribute('data-clerk-publishable-key', clerkKey);
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Clerk did not load'));
    document.head.append(script);
  });
  const clerk = (window as unknown as { Clerk: Clerk }).Clerk;
  await clerk.load({ telemetry: false });
  return clerk;
}

/** A fresh token that proves who this is, or null for a guest. Clerk renews it every minute. */
export async function signInToken(): Promise<string | null> {
  if (!wasSignedIn()) return null;
  const clerk = await loadClerk();
  const token = (await clerk?.session?.getToken()) ?? null;
  if (!token) rememberSignIn(false);
  return token;
}
