import '../styles/seats.css';
import type { Assignment } from '../../shared/types';
import { h } from './h';
import { lamp } from './icons';

const MOST = 40;

/** The class as rows of desk lamps: lit once a student has finished, dark while they work. */
export function seats({ started, finished }: Pick<Assignment, 'started' | 'finished'>): HTMLElement {
  const shown = Math.min(started, MOST);
  // With a very big class, each lamp stands for more than one student.
  const lit = started === 0 ? 0 : Math.floor((finished / started) * shown);
  return h('div.seats', { 'aria-hidden': 'true' }, Array.from({ length: shown }, (_, i) => h(`span.seat${i < lit ? '.is-lit' : ''}`, null, lamp())));
}

export function progressText({ started, finished }: Pick<Assignment, 'started' | 'finished'>): string {
  if (started === 0) return 'Nobody has started yet';
  const working = started - finished;
  return working === 0 ? `All ${started} finished` : `${finished} finished, ${working} still working`;
}

/** For empty screens: a row of desks, waiting. The first lamp turns on by itself. */
export const emptyHall = () => h('div.empty-hall', { 'aria-hidden': 'true' }, Array.from({ length: 5 }, () => h('span', null, lamp())));
