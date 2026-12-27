import { configure } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

configure({ reactStrictMode: true });

beforeEach(() => {
  Element.prototype.setPointerCapture = vi.fn<(pointerId: number) => void>();
  Element.prototype.releasePointerCapture = vi.fn<(pointerId: number) => void>();
});

afterEach(() => {
  vi.useRealTimers();
});
