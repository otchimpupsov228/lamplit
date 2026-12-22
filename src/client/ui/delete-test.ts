import { GUEST_DAYS } from '../../shared/keep';
import { api, ApiError } from '../api';
import { go } from '../router';
import { store } from '../store';
import { button, openModal, toast } from './components';
import { h } from './h';

/** For guests, at the end of a result. Null for work in an account: that goes with the account. */
export function deleteTestView(id: string): HTMLElement | null {
  const saved = store.attempts().find((a) => a.id === id);
  if (!saved) return null;
  return h(
    'section.delete-test',
    null,
    h('p.quiet', null, `This test deletes itself after ${GUEST_DAYS} days. You can also do it now.`),
    button('Delete this test', { kind: 'secondary', onclick: () => confirm() }),
  );

  function confirm(): void {
    openModal(
      'Delete this test?',
      [
        h('p', null, 'Your answers and result will be gone for good, here and on the server.'),
        ...(saved!.link ? [h('p.quiet', null, 'Your teacher won’t be able to see it any more either.')] : []),
      ],
      (close) => {
        const yes = button('Delete it', {
          onclick: async () => {
            (yes as HTMLButtonElement).disabled = true;
            try {
              await (saved!.kind === 'writing' ? api.deleteEssay(saved!) : api.deleteTest(saved!));
            } catch (error) {
              // "Not found" means it's already gone, for example deleted in another tab.
              if (!(error instanceof ApiError && error.code === 'not_found')) {
                (yes as HTMLButtonElement).disabled = false;
                toast('Couldn’t delete it. Check your connection and try again.');
                return;
              }
            }
            store.forgetAttempt(id);
            close();
            toast('Test deleted');
            go('/tests', true);
          },
        });
        return [button('Keep it', { kind: 'secondary', onclick: close }), yes];
      },
    );
  }
}
