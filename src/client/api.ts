import type { Absence, Answers, Assignment, AssignmentDetail, AttemptState, Essay, EssayState, History, LinkInfo, NewAssignment, Started, StudentWork, TestResult, TestSummary, User } from '../shared/types';
import { signInToken } from './clerk';

// The only file that talks to the server.

/** `code` is the server's reason, or "offline" if we never got an answer. */
export class ApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export interface AttemptKey {
  id: string;
  key: string;
}

export interface Progress {
  answers: Answers;
  flags: number[];
}

async function request<T>(method: string, path: string, key?: string, body?: unknown, keepalive = false): Promise<T> {
  let res: Response;
  try {
    const token = await signInToken(); // null for guests
    res = await fetch(`/api${path}`, {
      method,
      keepalive, // lets a last save finish even while the page is closing
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(key ? { 'X-Key': key } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('offline');
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? 'server_error');
  return data;
}

export const api = {
  tests: () => request<TestSummary[]>('GET', '/tests'),
  start: (testId: number, focus: boolean) => request<AttemptKey>('POST', '/attempts', undefined, { testId, focus }),
  state: (a: AttemptKey) => request<AttemptState>('GET', `/attempts/${a.id}/state`, a.key),
  save: (a: AttemptKey, progress: Progress, keepalive: boolean) =>
    request<{ savedAt: number }>('PUT', `/attempts/${a.id}/answers`, a.key, progress, keepalive),
  absences: (a: AttemptKey, absences: Absence[]) => request<{ ok: true }>('POST', `/attempts/${a.id}/absences`, a.key, { absences }, true),
  submit: (a: AttemptKey, progress: Progress) => request<{ ok: true }>('POST', `/attempts/${a.id}/submit`, a.key, progress),
  result: (a: AttemptKey) => request<TestResult>('GET', `/attempts/${a.id}/result`, a.key),

  deleteTest: (a: AttemptKey) => request<{ ok: true }>('POST', `/attempts/${a.id}/delete`, a.key),

  startEssay: (testId: number, focus: boolean) => request<AttemptKey>('POST', '/essays', undefined, { testId, focus }),
  essay: (e: AttemptKey) => request<EssayState>('GET', `/essays/${e.id}/state`, e.key),
  saveEssay: (e: AttemptKey, text: Essay, keepalive: boolean) =>
    request<{ savedAt: number }>('PUT', `/essays/${e.id}/text`, e.key, text, keepalive),
  essayAbsences: (e: AttemptKey, absences: Absence[]) => request<{ ok: true }>('POST', `/essays/${e.id}/absences`, e.key, { absences }, true),
  submitEssay: (e: AttemptKey, text: Essay) => request<{ ok: true }>('POST', `/essays/${e.id}/submit`, e.key, text),
  deleteEssay: (e: AttemptKey) => request<{ ok: true }>('POST', `/essays/${e.id}/delete`, e.key),

  link: (token: string) => request<LinkInfo>('GET', `/links/${token}/info`),
  startLink: (token: string, nickname: string, focus: boolean) => request<Started>('POST', `/links/${token}/start`, undefined, { nickname, focus }),

  assignments: () => request<Assignment[]>('GET', '/assignments'),
  createAssignment: (a: NewAssignment) => request<{ id: string }>('POST', '/assignments', undefined, a),
  dashboard: (id: string) => request<AssignmentDetail>('GET', `/assignments/${id}/dashboard`),
  studentWork: (id: string, work: string) => request<StudentWork>('GET', `/assignments/${id}/work/${work}`),
  changeAssignment: (id: string, what: 'open' | 'close' | 'delete') => request<{ ok: true }>('POST', `/assignments/${id}/${what}`),

  me: () => request<{ user: User | null }>('GET', '/me'),
  createProfile: (user: User) => request<{ user: User }>('POST', '/me', undefined, user),
  history: () => request<History>('GET', '/me/history'),
  deleteAccount: () => request<{ ok: true }>('POST', '/me/delete'),
  claim: (attempts: AttemptKey[], essays: AttemptKey[]) => request<{ claimed: number }>('POST', '/me/claim', undefined, { attempts, essays }),
};
