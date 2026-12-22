import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyUser } from '../src/worker/auth';
import type { Env } from '../src/worker/context';

// Real signatures, made here with our own key pair in Clerk's place.
// `cat` is the label Clerk puts on sign-in tokens.

const ours = generateKeyPairSync('rsa', { modulusLength: 2048 });
const env = { CLERK_JWT_KEY: ours.publicKey.export({ type: 'spki', format: 'pem' }) } as Env;
const SITE = 'https://lamplit.example';

function token(changes: Record<string, unknown> = {}, key: KeyObject = ours.privateKey): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: 'user_1', iss: 'https://test.clerk.accounts.dev', azp: SITE, sid: 'sess_1', iat: now - 10, nbf: now - 10, exp: now + 60, ...changes };
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${part({ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' })}.${part(claims)}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
}

describe('verifyUser', () => {
  it('accepts a real token', async () => {
    expect(await verifyUser(token(), env, SITE)).toBe('user_1');
  });
  it('refuses an expired token', async () => {
    const past = Math.floor(Date.now() / 1000) - 600;
    expect(await verifyUser(token({ iat: past, nbf: past, exp: past + 60 }), env, SITE)).toBeNull();
  });
  it('refuses a token signed by someone else', async () => {
    const fake = generateKeyPairSync('rsa', { modulusLength: 2048 });
    expect(await verifyUser(token({}, fake.privateKey), env, SITE)).toBeNull();
  });
  it('refuses a token whose content was changed', async () => {
    const [head, , signature] = token().split('.');
    const [, other] = token({ sub: 'user_2' }).split('.');
    expect(await verifyUser(`${head}.${other}.${signature}`, env, SITE)).toBeNull();
  });
  it('refuses a token made for another website, nonsense, and everything when no key is set', async () => {
    expect(await verifyUser(token({ azp: 'https://evil.example' }), env, SITE)).toBeNull();
    expect(await verifyUser('nonsense', env, SITE)).toBeNull();
    expect(await verifyUser(token(), {} as Env, SITE)).toBeNull();
  });
});
