/** Keeps the last server errors in memory for the admin page (console.error still prints them). */
export interface LoggedError { at: number; message: string }
const MAX = 60;
export const recentErrors: LoggedError[] = [];

const original = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const message = args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ').slice(0, 500);
  recentErrors.unshift({ at: Date.now(), message });
  if (recentErrors.length > MAX) recentErrors.length = MAX;
  original(...args);
};
process.on('unhandledRejection', (e) => console.error('[unhandled]', e));
