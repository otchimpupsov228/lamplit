import '../styles/link.css';
import { GUEST_DAYS } from '../../shared/keep';
import type { LinkInfo } from '../../shared/types';
import { getAccount, returnAfterSignIn, type Account } from '../account';
import { api, ApiError } from '../api';
import { go, type Page } from '../router';
import { store } from '../store';
import { button, messageState } from '../ui/components';
import { linkConsent } from '../ui/consent';
import { h } from '../ui/h';
import { icon } from '../ui/icons';
import { shell } from '../ui/shell';

// Where a teacher's link leads. Before anything starts, it says exactly what
// the teacher will and won't see.

const workPath = (kind: LinkInfo['kind'], id: string) => `/${kind === 'reading' ? 'test' : 'writing'}/${id}`;

export async function linkPage(token: string): Promise<Page> {
  const account = await getAccount();
  // A guest's earlier try is only known on this device.
  const saved = store.attempts().find((a) => a.link === token);
  let info: LinkInfo;
  try {
    info = await api.link(token);
  } catch (error) {
    const code = error instanceof ApiError ? error.code : '';
    if (code === 'no_such_link' && saved) {
      const open = button('Open my test', { href: workPath(saved.kind ?? 'reading', saved.id) });
      return { title: 'Your test', node: messageState('You already started this test', 'It’s saved on this device.', open) };
    }
    // The same words for wrong, closed and deleted links: we don't say which.
    if (code === 'no_such_link') return problem('This link doesn’t work', 'Check that you have the whole link, or ask your teacher for a new one.');
    if (code === 'too_many_tries') return problem('Too many tries', 'Wait a minute, then open the link again.');
    throw error;
  }
  const earlier = info.earlier ?? (saved && account.status === 'guest' ? { id: saved.id, finished: saved.done } : null);
  const node = shell(h('div.link-page', null, h('div.link-start', null, intro(info), action(token, info, account, earlier)), notice(info)));
  return { title: info.name, node };
}

const problem = (title: string, text: string): Page => ({ title, node: messageState(title, text) });

function intro(info: LinkInfo): HTMLElement {
  const what = info.kind === 'reading' ? 'Three passages and 40 questions.' : 'Two writing tasks. The first has a chart to describe.';
  return h(
    'div.link-intro',
    null,
    h('p.quiet', null, `${info.teacher} has a ${info.kind} test for you`),
    h('h1', null, info.name),
    h('p.link-time', null, icon('clock'), 'You get 60 minutes. The time can’t be paused.'),
    h('p.quiet', null, what),
  );
}

/** The sheet of paper: what the teacher can see, and what they can't. */
function notice(info: LinkInfo): HTMLElement {
  const work =
    info.kind === 'reading' ? ['Your score out of 40', 'Every answer you gave, right or wrong'] : ['Both of your essays, exactly as you wrote them', 'How many words you wrote'];
  const list = (name: 'check' | 'cross', items: string[]) => h('ul', null, items.map((text) => h('li', null, icon(name), text)));
  return h(
    'section.paper.link-notice',
    { 'aria-labelledby': 'notice-title' },
    h('h2', { id: 'notice-title' }, `What ${info.teacher} can see`),
    list('check', ['The name you use here', 'When you started, and how long you took', ...work, 'How often you left the test screen, and for how long']),
    h('h3', null, 'What they can’t see'),
    list('cross', ['Your email address', 'What you opened when you left', 'Tests you take without this link']),
    h('p', null, 'They see your name as soon as you start, and your work once you hand it in or the time runs out.'),
  );
}

function action(token: string, info: LinkInfo, account: Account, earlier: LinkInfo['earlier']): HTMLElement {
  if (info.isMine) {
    return h('div.link-action', null, h('p', null, 'This is your own link, shown the way your students see it.'), button('Back to your assignments', { href: '/', big: true }));
  }
  if (earlier) {
    const path = earlier.finished && info.kind === 'reading' ? `/result/${earlier.id}` : workPath(info.kind, earlier.id);
    return h(
      'div.link-action',
      null,
      h('p', null, earlier.finished ? 'You’ve already taken this test. Each person gets one try.' : 'You’ve started this test, and the time is running.'),
      button(earlier.finished ? 'See your result' : 'Continue the test', { href: path, big: true }),
    );
  }
  const signIn = () => {
    returnAfterSignIn(location.pathname);
    go('/sign-in');
  };
  if (account.status === 'new') {
    return h('div.link-action', null, h('p', null, 'Finish your account first. You’ll come straight back here.'), button('Choose a name', { big: true, onclick: signIn }));
  }

  const isGuest = account.status === 'guest';
  const name = h('input.field', { type: 'text', id: 'nickname', maxlength: 30, autocomplete: 'off', 'aria-describedby': 'nickname-help' });
  const trouble = h('p.form-problem', { role: 'alert' });
  const consent = linkConsent(info.teacher);
  const start = h('button.btn.btn-primary.btn-big', { type: 'submit' }, 'Start the test');
  const onsubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    trouble.textContent = '';
    if (isGuest && name.value.trim() === '') {
      trouble.textContent = 'Type a nickname first.';
      name.focus();
      return;
    }
    if (!consent.agreed()) {
      trouble.textContent = 'Tick the box to agree first.';
      consent.tick.focus();
      return;
    }
    start.disabled = true;
    try {
      const { id, key, kind } = await api.startLink(token, name.value, true);
      if (isGuest) store.addAttempt({ id, key, kind, testId: info.testId, startedAt: Date.now(), done: false, link: token });
      go(workPath(kind, id));
    } catch (error) {
      start.disabled = false;
      const code = error instanceof ApiError ? error.code : '';
      trouble.textContent = PROBLEMS[code] ?? 'Couldn’t start. Check your connection and try again.';
    }
  };
  return h(
    'form.link-action',
    { novalidate: true, onsubmit },
    isGuest
      ? [
          h('label', { for: 'nickname' }, 'Nickname'),
          name,
          h('p.quiet', { id: 'nickname-help' }, `Pick one ${info.teacher} will recognise. They’ll see it as “Guest: your nickname”.`),
        ]
      : h('p', null, 'You’re signed in as ', h('strong', null, account.user.name), `, so ${info.teacher} will see that name.`),
    consent.node,
    trouble,
    start,
    isGuest && h('p.link-sign-in', null, h('span.quiet', null, `Guest tests are deleted after ${GUEST_DAYS} days. An account keeps them longer.`), button('Sign in instead', { kind: 'secondary', onclick: signIn })),
  );
}

const PROBLEMS: Record<string, string> = {
  consent_needed: 'Tick the box to agree first.',
  no_such_link: 'This link doesn’t work any more. Ask your teacher for a new one.',
  link_full: 'This link is full. Tell your teacher, so they can make another one.',
  too_many_tries: 'Too many tries. Wait a minute, then try again.',
  bad_nickname: 'That nickname can’t be used. Try a shorter one.',
};
