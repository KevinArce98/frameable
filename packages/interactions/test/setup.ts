import { afterEach, vi } from 'vitest';

const endLiveSessions = () =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));

afterEach(() => {
  endLiveSessions();
  vi.useRealTimers();
  document.body.replaceChildren();
});
