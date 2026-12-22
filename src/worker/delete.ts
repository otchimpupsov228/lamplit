import { guestCutoff } from '../shared/keep';
import type { OwnedRow } from './context';

// Everything that deletes people's data. The database passes each deletion on
// (see "ON DELETE" in the migrations): work takes its absences with it, and an
// account takes its work. A teacher's links go too, but not their students' work.

/**
 * Deletes one test or essay taken without an account. Work in an account is only
 * deleted with the account; otherwise a student could wipe a score and use the
 * teacher's link a second time.
 */
export async function deleteGuestWork(db: D1Database, table: 'attempts' | 'essays', row: OwnedRow): Promise<boolean> {
  const { meta } = await db.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id IS NULL`).bind(row.id).run();
  return meta.changes > 0;
}

export async function deleteAccount(db: D1Database, userId: string): Promise<void> {
  await db.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
}

/** Runs once a day (the time is in wrangler.jsonc). */
export async function deleteOldGuestWork(db: D1Database, now: number): Promise<void> {
  const old = (table: string) => db.prepare(`DELETE FROM ${table} WHERE user_id IS NULL AND started_at < ?`).bind(guestCutoff(now));
  await db.batch([old('attempts'), old('essays')]);
}
