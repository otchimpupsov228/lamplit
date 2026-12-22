import '../styles/account.css';
import { h } from './h';

/** A form with one job: it blocks double clicks and shows what went wrong. */
export function form(title: string, fields: (Node | Node[] | false)[], action: string, onSubmit: () => Promise<void>): HTMLFormElement {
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
export class FormError extends Error {}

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
  console.warn('Account problem:', code ?? error);
  return CLERK_PROBLEMS[code ?? ''] ?? 'That didn’t work. Check your connection and try again.';
}

/** The field for the 6-digit code Clerk sends by email. */
export function codeField() {
  const input = h('input.field.code-field', { type: 'text', id: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6 });
  const read = () => {
    const code = input.value.replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) throw new FormError('The code has 6 digits.');
    return code;
  };
  return { node: [h('label', { for: 'code' }, 'Code'), input], read };
}
