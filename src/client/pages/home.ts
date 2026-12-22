import '../styles/home.css';
import { TEST_MS } from '../../shared/timer';
import type { TestSummary } from '../../shared/types';
import { api } from '../api';
import { go, type Page } from '../router';
import { store } from '../store';
import { button, messageState, openModal, toast } from '../ui/components';
import { h } from '../ui/h';
import { shell } from '../ui/shell';

// The list of tests. (The real landing page comes with a later milestone.)
export async function homePage(): Promise<Page> {
  const tests = await api.tests();
  // One lime button: the first test not tried yet.
  const tried = new Set(store.attempts().map((a) => a.testId));
  const next = tests.find((t) => !tried.has(t.id))?.id;
  const node = shell(
    h(
      'div.home-intro',
      null,
      h('h1', null, 'Choose a reading test'),
      h('p.quiet', null, 'Three passages, 40 questions, 60 minutes. Afterwards you see why each answer is right or wrong.'),
    ),
    tests.length > 0
      ? h('ul.tests', null, tests.map((t) => testCard(t, t.id === next)))
      : messageState('No tests yet', 'The test file is empty.'),
  );
  return { title: 'Lamplit', node };
}

function testCard(test: TestSummary, isNext: boolean): HTMLElement {
  const latest = store.attempts().filter((a) => a.testId === test.id).at(-1);
  const running = latest && !latest.done && Date.now() < latest.startedAt + TEST_MS;
  return h(
    'li.card.test-card',
    null,
    h('h2', null, `Test ${test.id}`),
    h('ol.test-titles', null, test.titles.map((title) => h('li', null, title))),
    h(
      'div.test-actions',
      null,
      running
        ? button('Continue', { href: `/test/${latest.id}` })
        : button(latest ? 'Take it again' : 'Start', { kind: isNext ? 'primary' : 'secondary', onclick: () => confirmStart(test) }),
      latest && !running && button('See last result', { kind: 'ghost', href: `/result/${latest.id}` }),
    ),
  );
}

function confirmStart(test: TestSummary): void {
  openModal(
    `Start Test ${test.id}?`,
    [
      h('p', null, 'The 60 minutes start straight away and can’t be paused, even if you close the page.'),
      h('p.quiet', null, 'Your answers save by themselves. You can come back on this device until the time is up.'),
    ],
    (close) => {
      const start = button('Start the test', {
        onclick: async () => {
          (start as HTMLButtonElement).disabled = true;
          try {
            const key = await api.start(test.id);
            store.addAttempt({ ...key, testId: test.id, startedAt: Date.now(), done: false });
            close();
            go(`/test/${key.id}`);
          } catch {
            (start as HTMLButtonElement).disabled = false;
            toast("Couldn't start the test. Check your connection and try again.");
          }
        },
      });
      return [button('Not yet', { kind: 'secondary', onclick: close }), start];
    },
  );
}
