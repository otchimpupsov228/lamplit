import type { StudentWork } from '../../shared/types';
import { api, ApiError } from '../api';
import type { Page } from '../router';
import { backLink, button, messageState } from '../ui/components';
import { h } from '../ui/h';
import { resultView } from './result';
import { essayView } from './writing';

/** One student's finished test or essay, as their teacher sees it. */
export async function studentWorkPage(id: string, workId: string): Promise<Page> {
  const path = `/assignments/${id}`;
  let work: StudentWork;
  try {
    work = await api.studentWork(id, workId);
  } catch (error) {
    const code = error instanceof ApiError ? error.code : '';
    const back = (label: string, href: string) => button(label, { href });
    if (code === 'not_finished') {
      return { title: 'Still working', node: messageState('Still working', 'You can see this once the student hands it in or the time runs out.', back('Back to the assignment', path)) };
    }
    if (code === 'not_found' || code === 'teachers_only') {
      return { title: 'Not found', node: messageState('Nothing to see here', 'This work was deleted, or it belongs to another account.', back('Go to your assignments', '/')) };
    }
    throw error;
  }
  const back = backLink(work.assignment, path);
  const node = work.result
    ? resultView(work.result, { teacher: { student: work.name, back } })
    : essayView(work.essay!, [back, h('h1', null, work.name), h('p.quiet', null, `Test ${work.essay!.testId} writing. Exactly as they wrote it, not graded.`)], 'Nothing written here.');
  return { title: work.name, node };
}
