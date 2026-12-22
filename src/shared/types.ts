// The shapes of the test content, shared by the server and the browser.

export type ChoiceType = 'tfng' | 'ynng' | 'mcq' | 'matchinfo' | 'headings';
export type TypedType = 'completion' | 'shortanswer' | 'summary';
export type QuestionType = ChoiceType | TypedType;

export interface Question {
  n: number;
  /** Summary questions have no text of their own: their gap is in the summary. */
  text?: string;
  opts?: Record<string, string>;
  answer: string;
  alt?: string[];
  exp: string;
}

export interface Group {
  type: QuestionType;
  instruction: string;
  options?: Record<string, string> | null;
  summary?: string;
  questions: Question[];
}

export interface Passage {
  title: string;
  paras: [letter: string, text: string][];
  groups: Group[];
}

export interface Mock {
  id: number;
  passages: Passage[];
  task1: { prompt: string; chart: Chart };
  task2: { prompt: string };
}

// What the browser gets DURING a test: the same, but without anything that
// gives the answer away. The answer fields don't exist on these types, so
// TypeScript stops us from sending them by accident.
export type PublicQuestion = Pick<Question, 'n' | 'text' | 'opts'>;
export type PublicGroup = Omit<Group, 'questions'> & { questions: PublicQuestion[] };
export type PublicPassage = Omit<Passage, 'groups'> & { groups: PublicGroup[] };
export interface PublicTest {
  id: number;
  passages: PublicPassage[];
}

export interface TestSummary {
  id: number;
  titles: string[];
  questions: number;
  words: number;
}

/** Answers by question number, e.g. { "1": "TRUE", "8": "art college" }. */
export type Answers = Record<string, string>;

export interface AttemptState {
  id: string;
  test: PublicTest;
  answers: Answers;
  flags: number[];
  startedAt: number;
  deadline: number;
  /** The server's clock, so a wrong clock on the student's device doesn't matter. */
  serverNow: number;
  finished: boolean;
  focus: FocusState | null;
}

export interface MarkedQuestion {
  n: number;
  type: QuestionType;
  passage: number;
  text: string;
  yours: string;
  yoursLabel: string;
  correct: string;
  correctLabel: string;
  also: string[];
  isCorrect: boolean;
  exp: string;
  /** Letters of the paragraphs that hold the answer (empty if it isn't in the passage). */
  paras: string[];
  flagged: boolean;
}

export interface Tally {
  correct: number;
  total: number;
}

/** What marking gives; the focus report is added to it. */
export interface MarkedTest {
  testId: number;
  score: number;
  total: number;
  secondsUsed: number;
  passages: (Tally & { title: string; paras: Passage['paras'] })[];
  types: (Tally & { type: QuestionType })[];
  questions: MarkedQuestion[];
}

export interface TestResult extends MarkedTest {
  focus: FocusReport | null;
}

// ---------- Writing ----------
export type Chart =
  | { kind: 'bar' | 'stacked'; title: string; ylabel: string; categories: string[]; series: Record<string, number[]> }
  | { kind: 'line'; title: string; ylabel: string; x: string[]; series: Record<string, number[]> }
  | { kind: 'pie'; title: string; charts: { title: string; labels: string[]; values: number[] }[] }
  | { kind: 'table'; title: string; headers: string[]; rows: (string | number)[][] }
  | { kind: 'process'; title: string; steps: string[] };

export interface Essay {
  task1: string;
  task2: string;
}

export interface EssayState {
  id: string;
  testId: number;
  task1: Mock['task1'];
  task2: Mock['task2'];
  text: Essay;
  deadline: number;
  serverNow: number;
  finished: boolean;
  focus: FocusState | null;
  /** Only once it's finished. */
  report: FocusReport | null;
}

// ---------- Focus report ----------
/** One time the student left the test screen. Milliseconds, on the server's clock. */
export interface Absence {
  leftAt: number;
  /** Null while they're still away. */
  returnedAt: number | null;
}

/** During a test. Null instead of this means: the student didn't agree, so don't record. */
export interface FocusState {
  /** When the student left, for absences that haven't ended yet. */
  open: number[];
}

export interface FocusReport {
  times: number;
  totalSeconds: number;
  longestSeconds: number;
  /** Each absence, in seconds from the start of the test. */
  away: { start: number; seconds: number }[];
  /** How long the test took. */
  testSeconds: number;
}

// ---------- Accounts ----------
export type Role = 'student' | 'teacher';

export interface User {
  name: string;
  role: Role;
}

export interface HistoryItem {
  id: string;
  testId: number;
  startedAt: number;
  finished: boolean;
}

export interface History {
  /** Newest first. The score is there once the test is finished. */
  attempts: (HistoryItem & { score: number | null })[];
  essays: HistoryItem[];
  /** Right answers per question type, over the latest finished tests. */
  types: (Tally & { type: QuestionType })[];
}

// ---------- Teacher links ----------
export type Kind = 'reading' | 'writing';

export interface NewAssignment {
  name: string;
  kind: Kind;
  testId: number;
}

export interface Assignment extends NewAssignment {
  id: string;
  /** The random part of the link. */
  token: string;
  createdAt: number;
  closed: boolean;
  started: number;
  finished: number;
}

/** One student in the dashboard. Everything except the name and start is empty until they finish. */
export interface StudentRow {
  id: string;
  name: string;
  startedAt: number;
  finished: boolean;
  secondsUsed: number | null;
  score: number | null;
  /** Words written in Task 1 and Task 2. */
  words: [number, number] | null;
  /** Null while they're working, or if nothing was recorded. */
  focus: Pick<FocusReport, 'times' | 'totalSeconds'> | null;
}

export interface QuestionStat {
  n: number;
  passage: number;
  type: QuestionType;
  text: string;
  correct: string;
  /** Wrong or blank. */
  missed: number;
  blank: number;
  /** The most common wrong answers. */
  wrong: { answer: string; count: number }[];
}

export interface AssignmentDetail {
  assignment: Assignment;
  students: StudentRow[];
  /** Over the finished tests only. Empty for writing. */
  questions: QuestionStat[];
}

export interface StudentWork {
  name: string;
  assignment: string;
  result: TestResult | null;
  essay: EssayState | null;
}

/** What a student sees before starting. */
export interface LinkInfo {
  name: string;
  teacher: string;
  kind: Kind;
  testId: number;
  isMine: boolean;
  earlier: { id: string; finished: boolean } | null;
}

/** The key is empty when the test belongs to an account. */
export interface Started {
  id: string;
  key: string;
  kind: Kind;
}
