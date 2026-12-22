import '../styles/test.css';
import '../styles/writing.css';
import type { Essay, EssayState } from '../../shared/types';
import { countWords, MAX_ESSAY_CHARS, MIN_WORDS } from '../../shared/words';
import { api, ApiError, type AttemptKey } from '../api';
import { go, type Page } from '../router';
import { store } from '../store';
import { createAutosave } from '../ui/autosave';
import { createFocusRecorder, sendWaiting } from '../ui/away';
import { chartView } from '../ui/charts';
import { createClock } from '../ui/clock';
import { button, messageState, openModal, tabs, toast } from '../ui/components';
import { deleteTestView } from '../ui/delete-test';
import { focusReportView } from '../ui/focus-report';
import { h } from '../ui/h';
import { lamp } from '../ui/icons';
import { shell } from '../ui/shell';
import { themeButton } from '../ui/theme';

type TaskName = 'task1' | 'task2';
const TASKS: TaskName[] = ['task1', 'task2'];

export async function writingPage(id: string): Promise<Page> {
  const saved = store.keyFor(id);
  let state: EssayState;
  try {
    await sendWaiting(id, (list) => api.essayAbsences(saved, list));
    state = await api.essay(saved);
  } catch (error) {
    if (!(error instanceof ApiError && error.code === 'not_found')) throw error;
    const text = 'It was started in another browser, or it belongs to an account you aren’t signed in to.';
    return { title: 'Essay not found', node: messageState('We can’t open this essay', text, button('Go to the tests', { href: '/tests' })) };
  }
  if (state.finished) {
    store.finishAttempt(id);
    return finishedView(state);
  }
  return writingScreen(saved, state);
}

function taskView(state: EssayState, task: TaskName): HTMLElement {
  const n = task === 'task1' ? 1 : 2;
  return h(
    'div.task',
    null,
    h('h2', null, `Task ${n}`),
    h('p.task-prompt', null, state[task].prompt),
    h('p.quiet', null, `Write at least ${MIN_WORDS[task]} words. About ${n === 1 ? 20 : 40} minutes is a good plan.`),
    task === 'task1' && chartView(state.task1.chart),
  );
}

const wordsText = (n: number) => `${n} ${n === 1 ? 'word' : 'words'}`;

function finishedView(state: EssayState): Page {
  const intro = [
    h('h1', null, `Your writing for Test ${state.testId}`),
    h('p.quiet', null, 'Saved as you wrote it. Lamplit doesn’t grade essays: ask a teacher or a friend to read them.'),
  ];
  return { title: `Test ${state.testId} writing`, node: essayView(state, intro, false, deleteTestView(state.id)) };
}

/** Both tasks with the finished text beside them. Teachers see the same page as the student. */
export function essayView(state: EssayState, intro: HTMLElement[], forTeacher = false, remove: HTMLElement | null = null): HTMLElement {
  const nothing = forTeacher ? 'Nothing written here.' : 'You didn’t write anything here.';
  return shell(
    ...intro,
    ...TASKS.map((task) =>
      h(
        'section.written',
        null,
        taskView(state, task),
        h(
          'article.paper.written-sheet',
          { 'aria-label': `Answer to ${task === 'task1' ? 'Task 1' : 'Task 2'}` },
          h('p.written-count', null, wordsText(countWords(state.text[task]))),
          h('p.written-text', null, state.text[task].trim() || nothing),
        ),
      ),
    ),
    focusReportView(state.report, forTeacher),
    remove,
  );
}

function writingScreen(saved: AttemptKey, state: EssayState): Page {
  // Text that never reached the server (a lost connection) is newer than the server's copy.
  const backup = store.backup<Essay>(saved.id);
  const text: Essay = { ...(backup ?? state.text) };
  let ending = false;

  const autosave = createAutosave({
    send: (closing) => api.saveEssay(saved, text, closing),
    keepCopy: () => store.setBackup(saved.id, text),
    dropCopy: () => store.clearBackup(saved.id),
    onServerTime: (now) => clock.sync(now),
    onTimeUp: () => void finish(),
  });
  if (backup) autosave.changed();

  const savedText = h('span.saved');
  const clock = createClock({
    deadline: state.deadline,
    serverNow: state.serverNow,
    onTick() {
      savedText.textContent = autosave.status();
      savedText.classList.toggle('has-failed', autosave.hasFailed());
    },
    onEnd: () => void finish(),
  });

  const recorder = createFocusRecorder({ id: saved.id, focus: state.focus, now: clock.now, send: (list) => api.essayAbsences(saved, list) });

  const views = TASKS.map((task) => {
    const counter = h('span.numbers');
    const area = h('textarea.sheet-input', {
      'aria-label': `Your answer to Task ${task === 'task1' ? 1 : 2}`,
      placeholder: 'Start writing here',
      maxlength: MAX_ESSAY_CHARS,
      spellcheck: 'false', // a spelling checker would do part of the exercise
      oninput: () => {
        text[task] = area.value;
        autosave.changed();
        drawCount();
      },
    });
    area.value = text[task];
    const drawCount = () => {
      const words = countWords(area.value);
      counter.textContent = words < MIN_WORDS[task] ? `${words} of ${MIN_WORDS[task]} words` : wordsText(words);
    };
    drawCount();
    return { task: taskView(state, task), sheet: h('div.paper.sheet', null, area, h('p.sheet-count', null, counter)) };
  });

  const taskPane = h('section.pane.passage-pane', { tabindex: '0', 'aria-label': 'Task' });
  const sheetPane = h('section.pane.sheet-pane', { 'aria-label': 'Your answer' });
  const showTask = (i: number) => {
    taskPane.replaceChildren(views[i]!.task);
    sheetPane.replaceChildren(views[i]!.sheet);
    taskPane.scrollTop = 0;
  };
  const taskTabs = tabs('Task', ['Task 1', 'Task 2'], showTask);

  const node = h(
    'div.test.writing',
    null,
    h(
      'header.test-bar',
      null,
      h('a.logo.wide-only', { href: '/tests', 'aria-label': 'Lamplit. Leave the test; the timer keeps running' }, lamp()),
      h('h1.wide-only', null, `Test ${state.testId} writing`),
      clock.node,
      recorder.label,
      h('span.bar-space'),
      savedText,
      h('span.wide-only', null, themeButton()),
      button('Hand in', { onclick: confirmFinish }),
      h('span.bar-break'),
      taskTabs.node,
    ),
    h('main.test-main', null, taskPane, sheetPane),
  );

  function confirmFinish(): void {
    openModal(
      'Hand in your writing?',
      [
        ...TASKS.map((task, i) => h('p', null, `Task ${i + 1}: ${wordsText(countWords(text[task]))} (aim for ${MIN_WORDS[task]} or more)`)),
        h('p.quiet', null, 'You can read it again afterwards, but not change it.'),
      ],
      (close) => [button('Keep writing', { kind: 'secondary', onclick: close }), button('Hand in', { onclick: () => (close(), void finish()) })],
    );
  }

  async function finish(): Promise<void> {
    if (ending) return;
    ending = true;
    try {
      await recorder.flush();
      await api.submitEssay(saved, text);
      stop();
      store.finishAttempt(saved.id);
      document.querySelector('dialog')?.remove();
      go(`/writing/${saved.id}`, true);
    } catch {
      if (clock.left() > 0) {
        ending = false;
        toast('Couldn’t reach the server. Your text is kept on this device. Try again in a moment.');
        return;
      }
      stop();
      const retry = button('Try again', { onclick: () => ((ending = false), void finish()) });
      node.replaceChildren(messageState('Time’s up, but we’re offline', 'Reconnect, then try again. Text saved before the time ran out is safe.', retry));
    }
  }

  function stop(): void {
    clock.stop();
    autosave.stop();
    recorder.stop();
  }

  showTask(0);
  clock.start();
  return {
    title: `Test ${state.testId} writing`,
    node,
    leave() {
      stop();
      if (ending) return;
      void autosave.save(true);
      recorder.leftPage();
    },
  };
}
