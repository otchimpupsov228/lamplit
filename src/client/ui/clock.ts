import { toast } from './components';
import { h } from './h';
import { icon } from './icons';

const WARNINGS = [10, 5, 1]; // minutes left
const LOW_TIME_MS = 5 * 60 * 1000;

interface Options {
  deadline: number;
  serverNow: number;
  onTick: () => void;
  onEnd: () => void;
}

/** The countdown. It follows the server's clock, so a wrong clock on this device doesn't matter. */
export function createClock({ deadline, serverNow, onTick, onEnd }: Options) {
  const time = h('span.clock-time');
  const node = h('div.clock', { role: 'timer', 'aria-label': 'Time left' }, icon('clock'), time);
  let offset = serverNow - Date.now(); // the server's clock minus this device's clock
  let ticking: ReturnType<typeof setInterval> | undefined;
  const left = () => deadline - (Date.now() + offset);
  let before = left();

  function tick(): void {
    const now = left();
    const seconds = Math.max(0, Math.ceil(now / 1000));
    time.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    node.classList.toggle('is-low', now <= LOW_TIME_MS);
    // Said once each (also by screen readers), not every second.
    for (const minutes of WARNINGS) {
      if (now <= minutes * 60_000 && before > minutes * 60_000) toast(minutes === 1 ? '1 minute left' : `${minutes} minutes left`);
    }
    before = now;
    onTick();
    if (now <= 0) onEnd();
  }

  return {
    node,
    left,
    /** What time it is on the server. */
    now: () => Date.now() + offset,
    sync: (now: number) => void (offset = now - Date.now()),
    start() {
      ticking = setInterval(tick, 500);
      tick();
    },
    stop: () => clearInterval(ticking),
  };
}
