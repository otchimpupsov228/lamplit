import { Hono } from 'hono';
import { acceptsAnswers } from '../shared/timer';
import type { LinkInfo, Started } from '../shared/types';
import type { AssignmentRow } from './assignments';
import { TABLES, type AppEnv, type Deps, type OwnedRow } from './context';
import { limitLinks } from './limit';
import { startWork } from './start';
import { readNickname } from './validate';

type LinkRow = AssignmentRow & { teacher: string };

/** The student's side of a teacher's link: look at it, then start the test. */
export function linkRoutes({ mocks, now }: Deps) {
  const app = new Hono<AppEnv & { Variables: { link: LinkRow } }>();

  app.use('/:token/*', limitLinks);
  // A closed link, a deleted one and one that never existed all give the same
  // answer, so nobody can find out which links are or were real.
  app.use('/:token/*', async (c, next) => {
    const link = await c.env.DB.prepare(
      `SELECT assignments.*, users.name AS teacher FROM assignments JOIN users ON users.id = teacher_id
       WHERE token = ? AND closed_at IS NULL`,
    )
      .bind(c.req.param('token'))
      .first<LinkRow>();
    if (!link || !mocks.some((m) => m.id === link.test_id)) return c.json({ error: 'no_such_link' }, 404);
    c.set('link', link);
    await next();
  });

  /** What this account already did through the link. Guests have no account to look it up by. */
  async function earlier(db: D1Database, link: LinkRow, userId: string | undefined) {
    if (!userId) return null;
    const row = await db
      .prepare(`SELECT * FROM ${TABLES[link.kind]} WHERE assignment_id = ? AND user_id = ?`)
      .bind(link.id, userId)
      .first<OwnedRow>();
    return row && { id: row.id, finished: row.submitted_at !== null || !acceptsAnswers(row.deadline, now()) };
  }

  app.get('/:token/info', async (c) => {
    const link = c.get('link');
    const info: LinkInfo = {
      name: link.name,
      teacher: link.teacher,
      kind: link.kind,
      testId: link.test_id,
      isMine: link.teacher_id === c.get('userId'),
      earlier: await earlier(c.env.DB, link, c.get('user')?.id),
    };
    return c.json(info);
  });

  app.post('/:token/start', async (c) => {
    const link = c.get('link');
    const user = c.get('user');
    if (c.get('userId') && !user) return c.json({ error: 'no_profile' }, 409);
    if (user?.id === link.teacher_id) return c.json({ error: 'own_link' }, 409);

    const body = (await c.req.json().catch(() => null)) as { focus?: unknown } | null;
    let guestName: string | null = null;
    if (!user) {
      guestName = readNickname(body);
      if (!guestName) return c.json({ error: 'bad_nickname' }, 400);
    }
    // The teacher gets a focus report, so the student has to agree to it first.
    if (body?.focus !== true) return c.json({ error: 'consent_needed' }, 400);
    const work = { testId: link.test_id, userId: user?.id ?? null, assignmentId: link.id, guestName, focus: true };
    const started = await startWork(c.env.DB, TABLES[link.kind], work, now());
    if (started) return c.json({ ...started, kind: link.kind } satisfies Started, 201);
    const before = await earlier(c.env.DB, link, user?.id);
    return before ? c.json({ id: before.id, key: '', kind: link.kind } satisfies Started) : c.json({ error: 'link_full' }, 409);
  });

  return app;
}
