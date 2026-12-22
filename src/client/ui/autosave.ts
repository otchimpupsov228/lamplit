import { ApiError } from '../api';

export const AUTOSAVE_MS = 20_000;

interface Options {
  /** Sends everything to the server. `closing` is true when the page may be about to close. */
  send: (closing: boolean) => Promise<{ savedAt: number }>;
  /** Keeps a copy on this device, and removes it once the server has everything. */
  keepCopy: () => void;
  dropCopy: () => void;
  /** The server's clock, sent back with every save. */
  onServerTime: (now: number) => void;
  /** The server refused the answers because the test is over. */
  onTimeUp: () => void;
}

/**
 * Sends the person's work to the server every 20 seconds if something changed, and
 * when the page is hidden. Until they arrive, a copy waits on this device.
 */
export function createAutosave({ send, keepCopy, dropCopy, onServerTime, onTimeUp }: Options) {
  let changes = 0;
  let savedChanges = 0;
  let savedAt: number | null = null;
  let saving = false;
  let failed = false;

  async function save(closing = false): Promise<void> {
    if (changes === savedChanges || (saving && !closing)) return;
    saving = true;
    const upTo = changes;
    try {
      const { savedAt: serverNow } = await send(closing);
      onServerTime(serverNow);
      savedChanges = upTo;
      savedAt = Date.now();
      failed = false;
      if (changes === upTo) dropCopy();
    } catch (error) {
      failed = true;
      if (error instanceof ApiError && error.code === 'time_up') onTimeUp();
    } finally {
      saving = false;
    }
  }

  const saveIfHidden = () => {
    if (document.hidden) void save(true);
  };
  const timer = setInterval(() => void save(), AUTOSAVE_MS);
  document.addEventListener('visibilitychange', saveIfHidden);

  return {
    save,
    changed() {
      changes += 1;
      keepCopy();
    },
    /** What the indicator in the top bar says. */
    status(): string {
      if (failed) return 'Offline. Kept on this device';
      if (savedAt === null) return changes === 0 ? 'Saves by itself' : 'Not saved yet';
      const seconds = Math.round((Date.now() - savedAt) / 1000);
      return seconds < 2 ? 'Saved just now' : seconds < 60 ? `Saved ${seconds}s ago` : `Saved ${Math.floor(seconds / 60)} min ago`;
    },
    hasFailed: () => failed,
    stop() {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', saveIfHidden);
    },
  };
}
