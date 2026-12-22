import type { Context, MiddlewareHandler } from 'hono';
import type { Kind, Mock, Role } from '../shared/types';
import { hashKey } from './keys';

// Things every group of routes needs: the types, and who may open what.

export interface Env {
  DB: D1Database;
  /** Both are public values, but they differ per copy of the app, so they're settings. */
  CLERK_PUBLISHABLE_KEY?: string;
  CLERK_JWT_KEY?: string;
  /** Cloudflare's own counter of tries per address. */
  LINK_LIMIT: RateLimit;
}

export interface UserRow {
  id: string;
  name: string;
  role: Role;
}

/** Where each kind of work is stored. */
export const TABLES = { reading: 'attempts', writing: 'essays' } as const satisfies Record<Kind, string>;

/** The part that attempts and essays have in common. */
export interface OwnedRow {
  id: string;
  key_hash: string;
  user_id: string | null;
  test_id: number;
  started_at: number;
  deadline: number;
  submitted_at: number | null;
  /** When the student agreed to the focus report. Null: nothing is recorded. */
  focus_agreed_at: number | null;
}

export interface AppEnv {
  Bindings: Env;
  Variables: {
    /** The signed-in person's id, already checked. Null for guests. */
    userId: string | null;
    /** Their profile. Null for guests and for people who haven't chosen a role yet. */
    user: UserRow | null;
  };
}

export interface Deps {
  mocks: Mock[];
  now: () => number;
}

/** Who may open an attempt or essay: its owner, or, if it has none, whoever has its key. */
async function mayOpen(c: Pick<Context<AppEnv>, 'req' | 'get'>, row: OwnedRow): Promise<boolean> {
  if (row.user_id !== null) return row.user_id === c.get('userId');
  return row.key_hash === (await hashKey(c.req.header('X-Key') ?? ''));
}

/**
 * Finds a row for the address `/something/:id/...`. A row that doesn't exist
 * and a row that belongs to someone else give the same answer, so the API
 * doesn't reveal which ones exist.
 */
export async function findOwned<Row extends OwnedRow>(c: Pick<Context<AppEnv>, 'env' | 'req' | 'get'>, table: 'attempts' | 'essays'): Promise<Row | null> {
  const row = await c.env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(c.req.param('id')).first<Row>();
  return row && (await mayOpen(c, row)) ? row : null;
}

/** For routes that only make sense with a finished account. */
export const needsAccount: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!c.get('user')) return c.json({ error: 'sign_in_first' }, 401);
  await next();
};

export const needsTeacher: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'sign_in_first' }, 401);
  if (user.role !== 'teacher') return c.json({ error: 'teachers_only' }, 403);
  await next();
};
