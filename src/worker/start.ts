import { deadlineFor } from '../shared/timer';
import { hashKey, newKey } from './keys';

export const MAX_PER_LINK = 200;

interface Work {
  testId: number;
  userId: string | null;
  assignmentId?: string;
  guestName?: string | null;
  /** The student ticked the box for the focus report. */
  focus: boolean;
}

/**
 * Starts a test or an essay: the server notes the time, so the browser can't
 * change it. Returns null if the link is full or this account already used it.
 * Both limits are checked inside the INSERT, so two quick clicks can't get past
 * them. (Without a link, `assignment_id = NULL` matches nothing: no limits.)
 */
export async function startWork(db: D1Database, table: 'attempts' | 'essays', work: Work, now: number) {
  const id = crypto.randomUUID();
  const key = newKey();
  const { meta } = await db
    .prepare(
      `INSERT INTO ${table} (id, key_hash, user_id, test_id, started_at, deadline, assignment_id, guest_name, focus_agreed_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?10
       WHERE (SELECT COUNT(*) FROM ${table} WHERE assignment_id = ?7) < ?9
         AND NOT EXISTS (SELECT 1 FROM ${table} WHERE assignment_id = ?7 AND user_id = ?3)`,
    )
    .bind(id, await hashKey(key), work.userId, work.testId, now, deadlineFor(now), work.assignmentId ?? null, work.guestName ?? null, MAX_PER_LINK, work.focus ? now : null)
    .run();
  return meta.changes > 0 ? { id, key } : null;
}
