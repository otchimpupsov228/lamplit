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

export interface TestResult {
  testId: number;
  score: number;
  total: number;
  secondsUsed: number;
  passages: (Tally & { title: string; paras: Passage['paras'] })[];
  types: (Tally & { type: QuestionType })[];
  questions: MarkedQuestion[];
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
