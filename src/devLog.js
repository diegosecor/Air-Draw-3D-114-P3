/**
 * DEV ONLY: sends the app's state and any errors to the local Vite dev
 * server, which prints them in its terminal (see vite.config.js). This lets
 * us debug what happens in a browser we can't look at directly.
 *
 * It only runs under `npm run dev` (import.meta.env.DEV); the production
 * build drops it, and it only ever talks to the same localhost server.
 */
const ENDPOINT = '/__airdraw-log';

function send(kind, data) {
  try {
    fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ kind, time: new Date().toLocaleTimeString(), ...data }) })
      // If the dev server is down the request fails; swallow it, otherwise the
      // failure itself would be reported as an error, fail again, and loop.
      .catch(() => {});
  } catch {
    // Logging must never break the app.
  }
}

/**
 * @param {() => object} getState  returns a snapshot of what to report
 */
export function startDevLog(getState) {
  if (!import.meta.env.DEV) return;

  window.addEventListener('error', (event) => send('error', { message: String(event.message) }));
  window.addEventListener('unhandledrejection', (event) => send('error', { message: String(event.reason) }));

  // Did the Space key actually reach the page?
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.code === 'Space' && !event.repeat) send('key', { code: event.code, target: event.target?.tagName });
    },
    true,
  );

  // Mirror errors, warnings and the trackers' info lines, including the error's cause.
  const describe = (a) =>
    a instanceof Error ? `${a.message}${a.cause ? ` <- ${a.cause.message ?? a.cause}` : ''}` : String(a);
  for (const level of ['error', 'warn', 'info']) {
    const original = console[level];
    console[level] = (...args) => {
      if (level !== 'info' || String(args[0]).startsWith('[trackers]')) {
        send(`console.${level}`, { message: args.map(describe).join(' ') });
      }
      original(...args);
    };
  }

  // Report the state whenever it changes, checked twice a second.
  let last = '';
  setInterval(() => {
    const state = JSON.stringify(getState());
    if (state === last) return;
    last = state;
    send('state', JSON.parse(state));
  }, 500);

  send('state', { ...getState(), note: 'page loaded', userAgent: navigator.userAgent });
}
