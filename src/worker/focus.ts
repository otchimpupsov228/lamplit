import { focusReport } from '../shared/focus';
import type { Absence, FocusReport, FocusState } from '../shared/types';
import type { OwnedRow } from './context';
import { readAbsences } from './validate';

/** Enough for any real test, and it stops someone from filling the database. */
export const MAX_ABSENCES = 200;

type Table = 'attempts' | 'essays';
const COLUMN = { attempts: 'attempt_id', essays: 'essay_id' } as const;

async function absencesOf(db: D1Database, table: Table, id: string): Promise<Absence[]> {
  const { results } = await db
    .prepare(`SELECT left_at AS leftAt, returned_at AS returnedAt FROM absences WHERE ${COLUMN[table]} = ?`)
    .bind(id)
    .all<Absence>();
  return results;
}

const endOf = (row: OwnedRow) => Math.min(row.submitted_at ?? row.deadline, row.deadline);

/** The report for a finished test, or null if the student didn't agree to one. */
export async function reportFor(db: D1Database, table: Table, row: OwnedRow): Promise<FocusReport | null> {
  if (row.focus_agreed_at === null) return null;
  return focusReport(await absencesOf(db, table, row.id), row.started_at, endOf(row));
}

/** The same for everyone in an assignment, with one query instead of one per student. */
export async function reportsFor(db: D1Database, table: Table, assignmentId: string, rows: OwnedRow[]): Promise<Map<string, FocusReport>> {
  const { results } = await db
    .prepare(
      `SELECT w.id, left_at AS leftAt, returned_at AS returnedAt
       FROM absences JOIN ${table} w ON w.id = ${COLUMN[table]} WHERE w.assignment_id = ?`,
    )
    .bind(assignmentId)
    .all<Absence & { id: string }>();
  const byWork = new Map<string, Absence[]>();
  for (const a of results) byWork.set(a.id, [...(byWork.get(a.id) ?? []), a]);
  const agreed = rows.filter((row) => row.focus_agreed_at !== null);
  return new Map(agreed.map((row) => [row.id, focusReport(byWork.get(row.id) ?? [], row.started_at, endOf(row))]));
}

/** What the test screen needs: whether to record, and any absence that hasn't ended yet. */
export async function focusState(db: D1Database, table: Table, row: OwnedRow): Promise<FocusState | null> {
  if (row.focus_agreed_at === null) return null;
  const all = await absencesOf(db, table, row.id);
  return { open: all.filter((a) => a.returnedAt === null).map((a) => a.leftAt) };
}

/** Stores absences until the test is handed in. After that the report can't change. Returns what went wrong, or null. */
export async function saveAbsences(db: D1Database, table: Table, row: OwnedRow, body: unknown, now: number) {
  if (row.focus_agreed_at === null) return 'not_recording';
  if (row.submitted_at !== null) return 'handed_in';
  const absences = readAbsences(body, row.started_at, now);
  if (!absences) return 'bad_absences';
  // One statement for the whole list. Known absences only get their missing
  // return time; a return time that's already there never changes.
  const column = COLUMN[table];
  await db.prepare(
    `INSERT INTO absences (${column}, left_at, returned_at)
     SELECT ?1, value ->> 'leftAt', value ->> 'returnedAt' FROM json_each(?2)
     WHERE (SELECT COUNT(*) FROM absences WHERE ${column} = ?1) < ?3
        OR EXISTS (SELECT 1 FROM absences WHERE ${column} = ?1 AND left_at = value ->> 'leftAt')
     ON CONFLICT (${column}, left_at) DO UPDATE SET returned_at = excluded.returned_at WHERE absences.returned_at IS NULL`,
  )
    .bind(row.id, JSON.stringify(absences), MAX_ABSENCES)
    .run();
  return null;
}
