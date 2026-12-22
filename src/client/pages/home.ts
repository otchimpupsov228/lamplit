import '../styles/home.css';
import { TYPE_LABELS } from '../../shared/content';
import { TEST_MS } from '../../shared/timer';
import type { History, Kind, TestSummary, User } from '../../shared/types';
import { getAccount } from '../account';
import { api } from '../api';
import { go, type Page } from '../router';
import { store } from '../store';
import { trendView } from '../ui/charts';
import { button, messageState, openModal, toast } from '../ui/components';
import { ownConsent } from '../ui/consent';
import { day } from '../ui/dates';
import { h } from '../ui/h';
import { shell } from '../ui/shell';
import { bars, byWeakness } from '../ui/bars';

/** One test or essay from the past, from this device (guests) or the server (accounts). Newest first. */
interface Past {
  id: string;
  kind: Kind;
  testId: number;
  startedAt: number;
  finished: boolean;
  score: number | null;
}

/** The address "/" is a different page for each kind of person: visitors get the landing page. */
export async function startPage(): Promise<Page> {
  const account = await getAccount();
  if (account.status === 'guest') return (await import('./landing')).landingPage();
  if (account.status === 'ready' && account.user.role === 'teacher') return (await import('./teacher')).teacherPage(account.user);
  return homePage();
}

export async function homePage(): Promise<Page> {
  const [account, tests] = await Promise.all([getAccount(), api.tests()]);
  if (account.status === 'new') {
    go('/sign-in', true); // still has to choose a name and role
    return { title: 'Lamplit', node: h('div') };
  }
  const user = account.status === 'ready' ? account.user : null;
  const history = user ? await api.history() : null;
  const past = history ? fromServer(history) : fromDevice();
  const next = nextTest(tests, past);

  const node = shell(
    intro(user),
    user && guestTestsNote(),
    history && progressView(history, past, next),
    tests.length > 0
      ? h('ul.tests', { 'aria-label': 'Tests' }, tests.map((t) => testCard(t, past, t === next)))
      : messageState('No tests yet', 'The test file is empty.'),
    user && past.some((p) => p.finished) ? historyView(past.filter((p) => p.finished)) : null,
  );
  return { title: 'Tests', node };
}

function fromServer(history: History): Past[] {
  const reading = history.attempts.map((a) => ({ ...a, kind: 'reading' as const }));
  const writing = history.essays.map((e) => ({ ...e, kind: 'writing' as const, score: null }));
  return [...reading, ...writing].sort((a, b) => b.startedAt - a.startedAt);
}

function fromDevice(): Past[] {
  return store
    .attempts()
    .map((a) => ({ ...a, kind: a.kind ?? 'reading', finished: a.done || Date.now() >= a.startedAt + TEST_MS, score: null }))
    .reverse();
}

/** The first reading test not tried yet or, once all are tried, the one with the lowest latest score. */
function nextTest(tests: TestSummary[], past: Past[]): TestSummary | undefined {
  const latest = (t: TestSummary) => past.find((p) => p.kind === 'reading' && p.testId === t.id);
  return tests.find((t) => !latest(t)) ?? [...tests].sort((a, b) => (latest(a)?.score ?? 0) - (latest(b)?.score ?? 0))[0];
}

function intro(user: User | null): HTMLElement {
  if (!user) {
    return h(
      'div.home-intro',
      null,
      h('h1', null, 'Choose a test'),
      h('p.quiet', null, 'Reading has three passages and 40 questions. Writing has two tasks. You get 60 minutes for each.'),
    );
  }
  return h(
    'div.home-intro',
    null,
    h('h1', null, user.role === 'teacher' ? 'Try the tests yourself' : `Hello, ${user.name}`),
    user.role === 'teacher' && h('p.quiet', null, 'Your own tests stay out of your assignments.'),
  );
}

// ---------- Progress (accounts only) ----------
function progressView(history: History, past: Past[], next: TestSummary | undefined): HTMLElement | null {
  const scores = history.attempts.flatMap((a) => (a.score === null ? [] : [a.score])).slice(0, 10).reverse();
  if (scores.length === 0) return null; // nothing to show yet; the tests below are the clear next step
  return h(
    'div.progress',
    null,
    h(
      'section.card',
      null,
      h('h2', null, 'Reading scores'),
      scores.length > 1 ? trendView(scores, 40) : h('p', null, h('strong.one-score', null, scores[0]!), h('span.quiet', null, ' out of 40. Take one more test to see a trend.')),
    ),
    h('section.card', null, h('h2', null, 'Weakest question types'), bars(byWeakness(history.types).slice(0, 3).map((t) => ({ ...t, label: TYPE_LABELS[t.type] })))),
    next
      ? h(
          'section.card.next-test',
          null,
          h('h2', null, `Next: Test ${next.id}`),
          h('p.quiet', null, past.some((p) => p.kind === 'reading' && p.testId === next.id) ? 'Your lowest score so far. See how much has changed.' : 'You haven’t tried this one yet.'),
          h('ol.test-titles', null, next.titles.map((title) => h('li', null, title))),
          startButton('reading', next, past, true),
        )
      : null,
  );
}

// ---------- Tests ----------
function startButton(kind: Kind, test: TestSummary, past: Past[], primary: boolean): HTMLElement {
  const running = past.find((p) => p.kind === kind && p.testId === test.id && !p.finished);
  if (running) return button(`Continue ${kind}`, { href: `/${kind === 'reading' ? 'test' : 'writing'}/${running.id}` });
  return button(`Start ${kind}`, { kind: primary ? 'primary' : 'secondary', onclick: () => confirmStart(kind, test) });
}

const linkTo = (p: Past) => `/${p.kind === 'reading' ? 'result' : 'writing'}/${p.id}`;

function testCard(test: TestSummary, past: Past[], isNext: boolean): HTMLElement {
  const last = (kind: Kind) => past.find((p) => p.kind === kind && p.testId === test.id && p.finished);
  const [reading, writing] = [last('reading'), last('writing')];
  // For accounts with scores, the "Next" card above already has the one main button.
  const primary = isNext && !past.some((p) => p.score !== null);
  return h(
    'li.card.test-card',
    null,
    h('h2', null, `Test ${test.id}`),
    h('ol.test-titles', null, test.titles.map((title) => h('li', null, title))),
    h('div.test-actions', null, startButton('reading', test, past, primary), startButton('writing', test, past, false)),
    (reading || writing) &&
      h(
        'p.test-links',
        null,
        reading && h('a', { href: linkTo(reading) }, reading.score === null ? 'Last reading result' : `Last reading: ${reading.score} of 40`),
        writing && h('a', { href: linkTo(writing) }, 'Last writing'),
      ),
  );
}

function historyView(past: Past[]): HTMLElement {
  return h(
    'section.history',
    null,
    h('h2', null, 'History'),
    h(
      'ul',
      null,
      past.map((p) =>
        h(
          'li',
          null,
          h('a', { href: linkTo(p) }, `Test ${p.testId} ${p.kind}`),
          h('span.quiet', null, day(p.startedAt)),
          h('span.numbers', null, p.score === null ? 'Saved' : `${p.score} of 40`),
        ),
      ),
    ),
  );
}

// ---------- Tests taken before signing in ----------
function guestTestsNote(): HTMLElement | null {
  const HIDE = 'lamplit:guest-note-hidden';
  const guest = store.attempts();
  if (guest.length === 0 || sessionStorage.getItem(HIDE)) return null;
  const add = async () => {
    const keys = (kind: Kind) => guest.filter((a) => (a.kind ?? 'reading') === kind).map(({ id, key }) => ({ id, key })).slice(-50);
    try {
      const { claimed } = await api.claim(keys('reading'), keys('writing'));
      store.forgetAttempts();
      toast(claimed === 1 ? 'Added 1 test to your account' : `Added ${claimed} tests to your account`);
      go(location.pathname, true);
    } catch {
      toast('Couldn’t add them. Check your connection and try again.');
    }
  };
  const note = h(
    'section.card.guest-note',
    null,
    h('p', null, `${guest.length === 1 ? '1 test was' : `${guest.length} tests were`} taken on this device without an account. Are they yours?`),
    h(
      'div.test-actions',
      null,
      button('Add to my account', { kind: 'secondary', onclick: () => void add() }),
      button('Not mine', { kind: 'ghost', onclick: () => (sessionStorage.setItem(HIDE, '1'), note.remove()) }),
    ),
  );
  return note;
}

// ---------- Starting ----------
function confirmStart(kind: Kind, test: TestSummary): void {
  const consent = ownConsent();
  openModal(
    `Start Test ${test.id} ${kind}?`,
    [
      h('p', null, 'The 60 minutes start straight away and can’t be paused, even if you close the page.'),
      h('p.quiet', null, 'Your work saves by itself, so you can come back to it until the time is up.'),
      consent.node,
    ],
    (close) => {
      const start = button('Start now', {
        onclick: async () => {
          (start as HTMLButtonElement).disabled = true;
          try {
            const key = await (kind === 'reading' ? api.start(test.id, consent.agreed()) : api.startEssay(test.id, consent.agreed()));
            // With an account, the server knows whose test this is; a guest needs the key.
            if ((await getAccount()).status !== 'ready') store.addAttempt({ ...key, kind, testId: test.id, startedAt: Date.now(), done: false });
            close();
            go(`/${kind === 'reading' ? 'test' : 'writing'}/${key.id}`);
          } catch {
            (start as HTMLButtonElement).disabled = false;
            toast('Couldn’t start. Check your connection and try again.');
          }
        },
      });
      return [button('Not yet', { kind: 'secondary', onclick: close }), start];
    },
  );
}
