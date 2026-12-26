import { enableAutoUnmount } from '@vue/test-utils';
import { afterEach, beforeEach, vi } from 'vitest';
import { mockPointerCapture } from './helpers';

enableAutoUnmount(afterEach);

beforeEach(() => {
  mockPointerCapture();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});
