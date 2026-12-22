import '../styles/dashboard.css';
import { GUEST_DAYS } from '../../shared/keep';
import type { Assignment, AssignmentDetail, StudentRow } from '../../shared/types';
import { api, ApiError } from '../api';
import { go, type Page } from '../router';
import { backLink, button, messageState, openModal, tabs, toast } from '../ui/components';
import { copyButton, linkFor } from '../ui/copy';
import { dayAndTime, duration, minutes } from '../ui/dates';
import { timesText } from '../ui/focus-report';
import { h } from '../ui/h';
import { heatmap } from '../ui/heatmap';
import { icon } from '../ui/icons';
import { emptyHall, progressText, seats } from '../ui/seats';
import { shell } from '../ui/shell';
import { describe } from './teacher';

export async function dashboardPage(id: string): Promise<Page> {
  let detail: AssignmentDetail;
  try {
    detail = await api.dashboard(id);
  } catch (error) {
    if (!(error instanceof ApiError && (error.code === 'not_found' || error.code === 'teachers_only'))) throw error;
    const back = button('Go to your assignments', { href: '/' });
    return { title: 'Not found', node: messageState('No assignment here', 'It was deleted, or it belongs to another account.', back) };
  }
  const { assignment, students, questions } = detail;
  const node = shell(
    head(assignment),
    students.length === 0
      ? h('div.hall-state', null, emptyHall(), h('h2', null, 'Nobody has started yet'), h('p.quiet', null, 'Send your students the link. They can sign in or just type a nickname.'))
      : questions.length > 0
        ? bothSides(assignment, students, heatmap(questions, assignment.finished))
        : studentTable(assignment, students),
  );
  return { title: assignment.name, node };
}

// ---------- The top: what it is, the link, and what you can do with it ----------
function head(a: Assignment): HTMLElement {
  const link = h('input.field.link-field', { type: 'text', readonly: true, value: linkFor(a.token), 'aria-label': 'Link for your students', onfocus: () => link.select() });
  const change = async (what: 'open' | 'close') => {
    try {
      await api.changeAssignment(a.id, what);
      toast(what === 'close' ? 'Link closed. Anyone who started can still finish.' : 'Link open again');
      go(location.pathname, true);
    } catch {
      toast('Couldn’t change the link. Check your connection and try again.');
    }
  };
  const remove = button('Delete', { kind: 'ghost', onclick: () => confirmDelete(a) });
  return h(
    'div.dash-head',
    null,
    backLink('Assignments', '/'),
    h('h1', null, a.name),
    h('p.quiet', null, describe(a)),
    a.started > 0 && h('div.dash-seats', null, seats(a), h('p.numbers', null, progressText(a))),
    a.closed
      ? h('div.link-row', null, h('p', null, 'This link is closed. Nobody new can start.'), button('Open it again', { kind: 'secondary', onclick: () => void change('open') }), remove)
      : h('div.link-row', null, link, copyButton(a.token, 'primary'), button('Close link', { kind: 'secondary', onclick: () => void change('close') }), remove),
  );
}

function confirmDelete(a: Assignment): void {
  openModal(
    `Delete “${a.name}”?`,
    [
      h('p', null, 'The link stops working, and you won’t be able to see these results again.'),
      h('p.quiet', null, 'Your students keep their own work.'),
    ],
    (close) => {
      const yes = button('Delete', {
        onclick: async () => {
          (yes as HTMLButtonElement).disabled = true;
          try {
            await api.changeAssignment(a.id, 'delete');
            close();
            toast('Assignment deleted');
            go('/', true);
          } catch {
            (yes as HTMLButtonElement).disabled = false;
            toast('Couldn’t delete it. Check your connection and try again.');
          }
        },
      });
      return [button('Keep it', { kind: 'secondary', onclick: close }), yes];
    },
  );
}

/** Side by side on a wide screen. On a phone there are tabs, like on the test screen. */
function bothSides(a: Assignment, students: StudentRow[], questions: HTMLElement): HTMLElement {
  const node = h('div.dash-body', { 'data-shown': '0' });
  const switcher = tabs('Show', ['Students', 'Questions'], (i) => (node.dataset.shown = String(i)));
  switcher.node.classList.add('dash-tabs');
  node.append(switcher.node, studentTable(a, students), questions);
  return node;
}

// ---------- Students ----------
interface Column {
  name: string;
  /** What to sort by. Null (still working) always goes last. */
  value: (s: StudentRow) => string | number | null;
  show: (s: StudentRow) => string | HTMLElement;
  /** The direction a first click gives: names from A, numbers from the highest. */
  firstUp: boolean;
}

function studentTable(a: Assignment, students: StudentRow[]): HTMLElement {
  const total = (s: StudentRow) => s.words && s.words[0] + s.words[1];
  const columns: Column[] = [
    { name: 'Student', value: (s) => s.name.toLowerCase(), show: (s) => s.name, firstUp: true },
    a.kind === 'reading'
      ? { name: 'Score', value: (s) => s.score, show: (s) => `${s.score}`, firstUp: false }
      : { name: 'Words', value: total, show: (s) => `${s.words![0]} + ${s.words![1]}`, firstUp: false },
    { name: 'Time', value: (s) => s.secondsUsed, show: (s) => minutes(s.secondsUsed!), firstUp: false },
    { name: 'Left test', value: (s) => s.focus && s.focus.times * 1e6 + s.focus.totalSeconds, show: leftCell, firstUp: false },
    { name: 'Started', value: (s) => s.startedAt, show: (s) => dayAndTime(s.startedAt), firstUp: false },
  ];
  let sorted = columns.length - 1; // latest first
  let up = false;

  const body = h('tbody');
  const heads = columns.map((column, i) =>
    h('th', { scope: 'col' }, h('button', { type: 'button', onclick: () => ((up = i === sorted ? !up : column.firstUp), (sorted = i), draw()) }, column.name, icon('sort'))),
  );
  function draw(): void {
    heads.forEach((th, i) => (i === sorted ? th.setAttribute('aria-sort', up ? 'ascending' : 'descending') : th.removeAttribute('aria-sort')));
    const { value } = columns[sorted]!;
    const rows = [...students].sort((x, y) => {
      const [p, q] = [value(x), value(y)];
      if (p === null || q === null) return Number(p === null) - Number(q === null);
      const order = typeof p === 'string' ? p.localeCompare(q as string) : p - (q as number);
      return up ? order : -order;
    });
    body.replaceChildren(...rows.map((s) => studentRow(a, s, columns)));
  }
  draw();
  return h(
    'section.dash-students',
    null,
    h('h2', null, 'Students'),
    a.kind === 'reading' && a.finished > 0 && h('p.quiet.numbers', null, averages(students)),
    h('table.students', null, h('thead', null, h('tr', null, heads)), body),
    h('p.quiet.students-note', null, `Tests from guests are deleted ${GUEST_DAYS} days after they start. Students can delete their own work earlier.`),
  );
}

/** Not coloured or ranked: it's a hint about focus, not a verdict. */
function leftCell({ focus }: StudentRow): HTMLElement {
  if (!focus) return h('span.quiet', null, 'Not recorded');
  return h('span.left-cell', null, timesText(focus.times), focus.times > 0 && h('span.quiet', null, duration(focus.totalSeconds)));
}

function averages(students: StudentRow[]): string {
  const done = students.filter((s) => s.finished);
  const mean = (pick: (s: StudentRow) => number) => done.reduce((sum, s) => sum + pick(s), 0) / done.length;
  return `On average ${Math.round(mean((s) => s.score!) * 10) / 10} of 40 in ${minutes(mean((s) => s.secondsUsed!))}`;
}

function studentRow(a: Assignment, s: StudentRow, [, ...others]: Column[]): HTMLElement {
  const name = s.finished ? h('a', { href: `/assignments/${a.id}/${s.id}` }, s.name) : h('span.no-link', null, s.name);
  return h(
    'tr',
    null,
    h('th', { scope: 'row' }, name, h('span.started-small.quiet', null, dayAndTime(s.startedAt))),
    s.finished
      ? others.map((column) => h('td', null, column.show(s)))
      : [h('td.quiet', { colspan: 3 }, 'Still working'), h('td', null, dayAndTime(s.startedAt))],
  );
}
