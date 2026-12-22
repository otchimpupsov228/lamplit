import '../styles/account.css';
import type { Role } from '../../shared/types';
import { forgetAccount, getAccount, setSignedIn } from '../account';
import { api } from '../api';
import { loadClerk } from '../clerk';
import { go, type Page } from '../router';
import { backLink, button, messageState } from '../ui/components';
import { codeField, form, FormError } from '../ui/form';
import { h } from '../ui/h';
import { shell } from '../ui/shell';

// Deleting an account. Clerk only deletes a sign-in after checking an email code
// again, so somebody who finds an open laptop can't do it. The steps are:
//   1. say what goes, and type "delete"
//   2. enter the code; then our data is deleted, and after it the sign-in at Clerk

type Clerk = NonNullable<Awaited<ReturnType<typeof loadClerk>>>;

export async function deleteAccountPage(): Promise<Page> {
  const title = 'Delete your account';
  const account = await getAccount();
  const clerk = account.status === 'guest' ? null : await loadClerk();
  if (!clerk?.session) {
    go('/sign-in', true);
    return { title, node: h('div') };
  }
  // Someone who signed in but never chose a name has a sign-in to delete, too.
  const role = account.status === 'ready' ? account.user.role : null;
  const box = h('div.account-box');
  const node = shell(backLink('Back', role ? '/account' : '/sign-in'), box);
  const onDeleted = () => {
    const goodbye = messageState('Your account is deleted', 'You can still take every test without one.', button('Go to the tests', { href: '/tests' }));
    node.replaceChildren(...shell(goodbye).childNodes); // a new frame, because the header said "Account"
    goodbye.querySelector('h1')!.focus();
  };
  box.append(warningStep(clerk, box, role, onDeleted));
  return { title, node };
}

const WHAT_GOES: Record<Role, string[]> = {
  student: ['Your tests, scores, essays and focus reports. Teachers lose them too.', 'Your name.', 'Your sign-in and email address.'],
  teacher: ['Your assignments and links, and the nicknames guests used.', 'Tests you took yourself.', 'Your name.', 'Your sign-in and email address.'],
};

function warningStep(clerk: Clerk, box: HTMLElement, role: Role | null, onDeleted: () => void): HTMLElement {
  const word = h('input.field', { type: 'text', id: 'confirm', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const list = role ? WHAT_GOES[role] : ['Your sign-in and email address.'];
  return form(
    'Delete your account',
    [
      h('p', null, 'This can’t be undone. It deletes:'),
      h('ul.delete-list', null, list.map((text) => h('li', null, text))),
      role === 'teacher' && h('p.quiet', null, 'Your students keep their own tests, but you won’t be able to see them.'),
      h('label', { for: 'confirm' }, 'Type “delete” to confirm'),
      word,
    ],
    'Email me a code',
    async () => {
      if (word.value.trim().toLowerCase() !== 'delete') throw new FormError('Type the word delete first.');
      await sendCode(clerk);
      box.replaceChildren(codeStep(clerk, onDeleted));
      box.querySelector('input')?.focus();
    },
  );
}

async function sendCode(clerk: Clerk): Promise<void> {
  const check = await clerk.session!.startVerification({ level: 'first_factor' });
  const factor = check.supportedFirstFactors?.find((f) => f.strategy === 'email_code');
  if (!factor) throw new FormError('This account can’t be checked with an email code.');
  await clerk.session!.prepareFirstFactorVerification({ strategy: 'email_code', emailAddressId: factor.emailAddressId });
}

function codeStep(clerk: Clerk, onDeleted: () => void): HTMLElement {
  const code = codeField();
  let checked = false;
  return form(
    'Check your email',
    [h('p.quiet', null, 'We sent a 6-digit code to your email address. Once you enter it, everything is deleted.'), code.node],
    'Delete everything',
    async () => {
      // A code works once, so a second try after a lost connection skips this.
      if (!checked) {
        const { status } = await clerk.session!.attemptFirstFactorVerification({ strategy: 'email_code', code: code.read() });
        if (status !== 'complete') throw new FormError('This account needs another step that Lamplit doesn’t support.');
        checked = true;
      }
      await api.deleteAccount();
      try {
        await clerk.user!.delete();
      } catch (error) {
        setSignedIn(); // still signed in, but the profile is gone: ask the server again next time
        console.warn('Clerk could not delete the sign-in:', error);
        throw new FormError('Your tests and data are deleted, but your sign-in isn’t yet. Try again in a moment.');
      }
      forgetAccount();
      onDeleted();
    },
  );
}
