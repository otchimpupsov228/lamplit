import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './context';

/**
 * Who to count together. One person with an IPv6 connection owns a whole block
 * of addresses (a /64), so for those only the first four groups count.
 */
export function addressGroup(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [start = '', end] = ip.split('::');
  const groups = start.split(':').filter(Boolean);
  if (end !== undefined) {
    const missing = 8 - groups.length - end.split(':').filter(Boolean).length;
    groups.push(...Array<string>(Math.max(missing, 0)).fill('0'), ...end.split(':').filter(Boolean));
  }
  return groups.slice(0, 4).join(':');
}

/**
 * Limits how often one address can try links. Cloudflare does the counting (the
 * numbers are in wrangler.jsonc), so we never store anyone's IP address.
 */
export const limitLinks: MiddlewareHandler<AppEnv> = async (c, next) => {
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown'; // set by Cloudflare; visitors can't fake it
  const { success } = await c.env.LINK_LIMIT.limit({ key: addressGroup(ip) });
  if (!success) return c.json({ error: 'too_many_tries' }, 429);
  await next();
};
