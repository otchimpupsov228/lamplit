import '../styles/account.css';
import type { Role } from '../../shared/types';
import { getAccount, placeAfterSignIn, setSignedIn, setUser } from '../account';
import { api } from '../api';
import { loadClerk } from '../clerk';
import { go, type Page } from '../router';
import { button, messageState } from '../ui/components';
import { h } from '../ui/h';
import { shell } from '../ui/shell';

// Signing in with a code sent by email, so there's no password to steal or
// forget. Clerk sends the code and checks it. The steps are:
//   1. email   2. code   3. (first time only) name and role

type Mode = 'sign-in' | 'sign-up';
type Clerk = NonNullable<Awaited<ReturnType<typeof loadClerk>>>;

export async function signInPage(): Promise<Page> {
  const title = 'Sign in';
  const account = await getAccount();
  if (account.status === 'ready') {
    go('/', true);
    return { title, node: h('div') };
  }
  const box = h('div.account-box');
  const node = shell(box);
  if (account.status === 'new') {
    box.replaceChildren(profileStep());
    return { title: 'Finish your account', node };
  }
  const clerk = await loadClerk();
  if (!clerk) {
    const text = 'This copy of Lamplit runs without accounts. You can still take every test.';
    return { title, node: messageState('Accounts aren’t set up here', text, button('Go to the tests', { href: '/tests' })) };
  }
  box.replaceChildren(emailStep(clerk, box, 'sign-in'));
  return { title, node };
}

/** A form with one job: it blocks double clicks and shows what went wrong. */
function form(title: string, fields: (Node | false)[], action: string, onSubmit: () => Promise<void>): HTMLFormElement {
  const problem = h('p.form-problem', { role: 'alert' });
  const submit = h('button.btn.btn-primary.btn-big', { type: 'submit' }, action);
  const node = h(
    'form.account-form',
    {
      novalidate: true,
      onsubmit: async (e: SubmitEvent) => {
        e.preventDefault();
        submit.disabled = true;
        problem.replaceChildren();
        try {
          await onSubmit();
        } catch (error) {
          problem.replaceChildren(explain(error));
        }
        submit.disabled = false;
      },
    },
    h('h1', null, title),
    fields,
    problem,
    submit,
  );
  return node;
}

/** A problem we can explain ourselves. */
class FormError extends Error {}

const CLERK_PROBLEMS: Record<string, string> = {
  form_identifier_not_found: 'There’s no account with this email yet. Choose “Create an account” below.',
  form_identifier_exists: 'This email already has an account. Choose “Sign in” below.',
  form_param_format_invalid: 'That doesn’t look like an email address.',
  form_code_incorrect: 'That code isn’t right. Check the email and try again.',
  verification_expired: 'That code has expired. Go back and ask for a new one.',
  verification_failed: 'Too many wrong codes. Go back and ask for a new one.',
  too_many_requests: 'Too many tries. Wait a minute, then try again.',
};

function explain(error: unknown): string {
  if (error instanceof FormError) return error.message;
  const code = (error as { errors?: { code?: string }[] }).errors?.[0]?.code;
  console.warn('Sign-in problem:', code ?? error);
  return CLERK_PROBLEMS[code ?? ''] ?? 'That didn’t work. Check your connection and try again.';
}

function emailStep(clerk: Clerk, box: HTMLElement, mode: Mode): HTMLElement {
  const isNew = mode === 'sign-up';
  const email = h('input.field', { type: 'email', id: 'email', autocomplete: 'email', autocapitalize: 'none' });
  const oldEnough = h('input', { type: 'checkbox' });
  const swap = button(isNew ? 'Sign in' : 'Create an account', { kind: 'secondary', onclick: () => box.replaceChildren(emailStep(clerk, box, isNew ? 'sign-in' : 'sign-up')) });
  return h(
    'div',
    null,
    form(
      isNew ? 'Create an account' : 'Sign in',
      [
        h('p.quiet', null, isNew ? 'It keeps your scores and essays together on any device.' : 'We’ll email you a code. No password needed.'),
        h('label', { for: 'email' }, 'Email'),
        email,
        isNew && h('label.check', null, oldEnough, h('span', null, 'I’m 16 or older')),
        isNew && h('p.quiet', null, 'Under 16? You can take every test without an account.'),
        h('div', { id: 'clerk-captcha' }), // Clerk may show its “are you human” check here
      ],
      'Email me a code',
      async () => {
        const address = email.value.trim();
        if (!/^\S+@\S+\.\S+$/.test(address)) throw new FormError('Type your email address, like name@example.com.');
        if (isNew && !oldEnough.checked) throw new FormError('Accounts are for people aged 16 or older. You can take every test without one.');
        if (isNew) await sendSignUpCode(clerk, address);
        else await sendSignInCode(clerk, address);
        box.replaceChildren(codeStep(clerk, box, mode, address));
        box.querySelector('input')?.focus();
      },
    ),
    h('div.account-swap', null, h('span.quiet', null, isNew ? 'Already have an account?' : 'New here?'), swap),
  );
}

async function sendSignInCode(clerk: Clerk, email: string): Promise<void> {
  const signIn = await clerk.client!.signIn.create({ identifier: email });
  const factor = signIn.supportedFirstFactors?.find((f) => f.strategy === 'email_code');
  if (!factor) throw new FormError('This account can’t sign in with an email code.');
  await signIn.prepareFirstFactor({ strategy: 'email_code', emailAddressId: factor.emailAddressId });
}

async function sendSignUpCode(clerk: Clerk, email: string): Promise<void> {
  const signUp = await clerk.client!.signUp.create({ emailAddress: email });
  await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
}

function codeStep(clerk: Clerk, box: HTMLElement, mode: Mode, address: string): HTMLElement {
  const input = h('input.field.code-field', { type: 'text', id: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6 });
  return h(
    'div',
    null,
    form(
      'Check your email',
      [h('p.quiet', null, `We sent a 6-digit code to ${address}.`), h('label', { for: 'code' }, 'Code'), input],
      'Continue',
      async () => {
        const code = input.value.replace(/\s/g, '');
        if (!/^\d{6}$/.test(code)) throw new FormError('The code has 6 digits.');
        const { signIn, signUp } = clerk.client!;
        const done =
          mode === 'sign-in' ? await signIn.attemptFirstFactor({ strategy: 'email_code', code }) : await signUp.attemptEmailAddressVerification({ code });
        if (done.status !== 'complete') throw new FormError('This account needs another step that Lamplit doesn’t support.');
        await clerk.setActive({ session: done.createdSessionId });
        setSignedIn();
        if ((await getAccount()).status === 'new') box.replaceChildren(profileStep());
        else go(placeAfterSignIn());
      },
    ),
    h('div.account-swap', null, button('Use another email', { kind: 'secondary', onclick: () => box.replaceChildren(emailStep(clerk, box, mode)) })),
  );
}

export function profileStep(): HTMLElement {
  const name = h('input.field', { type: 'text', id: 'name', maxlength: 40, autocomplete: 'nickname' });
  const roles: [Role, string, string][] = [
    ['student', 'I’m a student', 'Take tests and follow your progress.'],
    ['teacher', 'I’m a teacher', 'Give tests to your students.'],
  ];
  const picks = roles.map(([value]) => h('input', { type: 'radio', name: 'role', value }));
  return form(
    'One last thing',
    [
      h('label', { for: 'name' }, 'Name to show'),
      name,
      h('p.quiet', null, 'A nickname is fine. If a teacher gives you a test, they’ll see this name.'),
      h(
        'fieldset.roles',
        null,
        h('legend', null, 'Which one are you?'),
        roles.map(([, title, text], i) => h('label.role', null, picks[i], h('strong', null, title), h('span.quiet', null, text))),
      ),
      h('p.quiet', null, 'You can’t change this later.'),
    ],
    'Finish',
    async () => {
      const role = picks.find((p) => p.checked)?.value as Role | undefined;
      if (name.value.trim() === '') throw new FormError('Type a name first.');
      if (!role) throw new FormError('Choose student or teacher.');
      const { user } = await api.createProfile({ name: name.value, role });
      setUser(user);
      go(placeAfterSignIn());
    },
  );
}
