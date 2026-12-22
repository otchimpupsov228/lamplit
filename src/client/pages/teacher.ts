import '../styles/teacher.css';
import type { Assignment, Kind, TestSummary, User } from '../../shared/types';
import { api, ApiError } from '../api';
import { go, type Page } from '../router';
import { button, openModal, tabs } from '../ui/components';
import { copyButton } from '../ui/copy';
import { day } from '../ui/dates';
import { h } from '../ui/h';
import { emptyHall, progressText, seats } from '../ui/seats';
import { shell } from '../ui/shell';

/** The teacher's home: every assignment, and how far the students are. */
export async function teacherPage(user: User): Promise<Page> {
  const [assignments, tests] = await Promise.all([api.assignments(), api.tests()]);
  const create = (big = false) => button('New assignment', { big, onclick: () => newAssignment(tests) });
  const node =
    assignments.length === 0
      ? shell(
          h(
            'div.hall-state',
            null,
            emptyHall(),
            h('h1', null, `The hall is ready, ${user.name}`),
            h('p.quiet', null, 'Choose a test and send your students a link. Each lamp lights up when someone finishes.'),
            create(true),
            tryTests(),
          ),
        )
      : shell(
          h('div.teacher-head', null, h('h1', null, 'Your assignments'), create()),
          h('ul.assignments', null, assignments.map(assignmentRow)),
          tryTests(),
        );
  return { title: 'Your assignments', node };
}

const tryTests = () => h('p.try-tests', null, h('span.quiet', null, 'Want to see what they get?'), h('a', { href: '/tests' }, 'Try the tests yourself'));

export const describe = (a: Assignment) => `Test ${a.testId} ${a.kind}, ${day(a.createdAt)}`;

function assignmentRow(a: Assignment): HTMLElement {
  return h(
    `li.assignment${a.closed ? '.is-closed' : ''}`,
    null,
    h('div', null, h('h2', null, h('a', { href: `/assignments/${a.id}` }, a.name)), h('p.quiet', null, describe(a))),
    h('div.assignment-progress', null, seats(a), h('p.numbers', null, progressText(a))),
    a.closed ? h('span.closed-label', null, 'Closed') : copyButton(a.token, 'secondary'),
  );
}

function newAssignment(tests: TestSummary[]): void {
  let kind: Kind = 'reading';
  const name = h('input.field', { type: 'text', id: 'assignment-name', maxlength: 60, autocomplete: 'off', 'aria-describedby': 'assignment-name-help' });
  const test = h('select.field', { id: 'assignment-test', onchange: () => drawTitles() }, tests.map((t) => h('option', { value: t.id }, `Test ${t.id}`)));
  const titles = h('ol.test-titles', null);
  const trouble = h('p.form-problem', { role: 'alert' });
  const kinds = tabs('Kind of test', ['Reading', 'Writing'], (i) => {
    kind = i === 0 ? 'reading' : 'writing';
    drawTitles();
  });
  function drawTitles(): void {
    const chosen = tests.find((t) => t.id === Number(test.value));
    const lines = kind === 'reading' ? (chosen?.titles ?? []) : ['Task 1: describe a chart', 'Task 2: write an essay'];
    titles.replaceChildren(...lines.map((line) => h('li', null, line)));
  }
  drawTitles();

  const create = async (e: Event) => {
    e.preventDefault();
    trouble.textContent = '';
    if (name.value.trim() === '') {
      trouble.textContent = 'Give it a name first.';
      name.focus();
      return;
    }
    submit.disabled = true;
    try {
      const { id } = await api.createAssignment({ name: name.value, kind, testId: Number(test.value) });
      form.closest('dialog')!.close();
      go(`/assignments/${id}`);
    } catch (error) {
      submit.disabled = false;
      trouble.textContent =
        error instanceof ApiError && error.code === 'too_many_assignments'
          ? 'You have 50 assignments, which is the most you can have. Delete an old one first.'
          : 'Couldn’t create it. Check your connection and try again.';
    }
  };
  const submit = h('button.btn.btn-primary', { type: 'submit', form: 'new-assignment' }, 'Create link');
  const form = h(
    'form.assignment-form',
    { id: 'new-assignment', novalidate: true, onsubmit: create },
    h('label', { for: 'assignment-name' }, 'Name'),
    name,
    h('p.quiet', { id: 'assignment-name-help' }, 'Your students see this name, for example “Class 9B, week 2”.'),
    h('label', { for: 'assignment-test' }, 'Test'),
    h('div.assignment-test', null, test, kinds.node),
    titles,
    trouble,
  );
  openModal('New assignment', [form], (close) => [button('Cancel', { kind: 'secondary', onclick: close }), submit]);
  name.focus();
}
