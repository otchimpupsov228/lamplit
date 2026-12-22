import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { toSummary } from '../shared/content';
import type { Mock } from '../shared/types';
import { assignmentRoutes } from './assignments';
import { attemptRoutes } from './attempts';
import { verifyUser } from './auth';
import type { AppEnv, UserRow } from './context';
import { essayRoutes } from './essays';
import { linkRoutes } from './links';
import { meRoutes } from './me';

interface Options {
  /** The clock. Tests pass in their own, to jump past a deadline without waiting an hour. */
  now?: () => number;
  /** Checks a sign-in token. Most tests replace it, so they don't need real tokens. */
  verify?: typeof verifyUser;
}

export function createApp(mocks: Mock[], { now = Date.now, verify = verifyUser }: Options = {}) {
  const app = new Hono<AppEnv>().basePath('/api');
  const deps = { mocks, now };

  app.use(bodyLimit({ maxSize: 100 * 1024, onError: (c) => c.json({ error: 'too_big' }, 413) }));
  app.use(async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store'); // answers and results must not be cached
    c.header('X-Content-Type-Options', 'nosniff');
  });
  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((err, c) => {
    console.error(err); // details go to the server log, not to the browser
    return c.json({ error: 'server_error' }, 500);
  });

  // Every request: who is this? No token means a guest. A bad token is refused
  // rather than treated as a guest, so a mistake can't go unnoticed.
  app.use(async (c, next) => {
    c.set('userId', null);
    c.set('user', null);
    const header = c.req.header('Authorization');
    if (header !== undefined) {
      const userId = await verify(header.replace(/^Bearer /, ''), c.env, new URL(c.req.url).origin);
      if (!userId) return c.json({ error: 'sign_in_expired' }, 401);
      c.set('userId', userId);
      c.set('user', await c.env.DB.prepare('SELECT id, name, role FROM users WHERE id = ?').bind(userId).first<UserRow>());
    }
    await next();
  });

  // Null when accounts aren't set up on this copy; the app then works for guests only.
  app.get('/config', (c) => c.json({ clerkKey: (c.env.CLERK_JWT_KEY && c.env.CLERK_PUBLISHABLE_KEY) || null }));
  app.get('/tests', (c) => c.json(mocks.map(toSummary)));
  app.route('/attempts', attemptRoutes(deps));
  app.route('/essays', essayRoutes(deps));
  app.route('/me', meRoutes(deps));
  app.route('/assignments', assignmentRoutes(deps));
  app.route('/links', linkRoutes(deps));
  return app;
}
