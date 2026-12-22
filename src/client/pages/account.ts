import '../styles/account.css';
import { getAccount, signOut } from '../account';
import { go, type Page } from '../router';
import { button, toast } from '../ui/components';
import { h } from '../ui/h';
import { shell } from '../ui/shell';

export async function accountPage(): Promise<Page> {
  const account = await getAccount();
  if (account.status !== 'ready') {
    go('/sign-in', true);
    return { title: 'Sign in', node: h('div') };
  }
  const leave = async () => {
    try {
      await signOut();
      go('/');
    } catch {
      toast('Couldn’t sign out. Check your connection and try again.');
    }
  };
  const node = shell(
    h(
      'div.account-box.account-form',
      null,
      h('h1', null, account.user.name),
      h('p.quiet', null, account.user.role === 'teacher' ? 'Teacher account' : 'Student account'),
      button('Sign out', { kind: 'secondary', onclick: () => void leave() }),
      h(
        'div.account-swap',
        null,
        h('p.quiet', null, 'See ', h('a', { href: '/privacy' }, 'what Lamplit stores'), ' about you.'),
        button('Delete my account and data', { kind: 'secondary', href: '/account/delete' }),
      ),
    ),
  );
  return { title: 'Your account', node };
}
