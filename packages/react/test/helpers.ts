import { act } from '@testing-library/react';
import { vi } from 'vitest';
import type { Frame } from '../src';

export const start: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };

export const pointer = (clientX: number, clientY: number, extra: object = {}) => ({
  pointerId: 1,
  button: 0,
  clientX,
  clientY,
  ...extra,
});

export const phasesOf = (spy: { mock: { calls: { phase: string }[][] } }) =>
  spy.mock.calls.flatMap(([transaction]) => (transaction ? [transaction.phase] : []));

export const nextFrame = () =>
  act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

export const fakeFrames = () =>
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });

export const passFrames = (count: number) => {
  for (let passed = 0; passed < count; passed += 1)
    act(() => {
      vi.advanceTimersToNextFrame();
    });
};
