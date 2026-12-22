import { verifyToken } from '@clerk/backend';
import type { Env } from './context';

/**
 * Checks a sign-in token and returns the person's id, or null if the token is
 * fake, expired, or was made for another website. Clerk signs its tokens with a
 * private key only Clerk has; we check the signature with the matching public key.
 */
export async function verifyUser(token: string, env: Env, origin: string): Promise<string | null> {
  if (!env.CLERK_JWT_KEY) return null;
  try {
    const { sub } = await verifyToken(token, { jwtKey: env.CLERK_JWT_KEY, authorizedParties: [origin] });
    return sub;
  } catch {
    return null;
  }
}
