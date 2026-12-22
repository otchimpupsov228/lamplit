const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const day = (ms: number) => DAY.format(ms);
export const dayAndTime = (ms: number) => TIME.format(ms);
export const minutes = (seconds: number) => `${Math.max(1, Math.round(seconds / 60))} min`;
