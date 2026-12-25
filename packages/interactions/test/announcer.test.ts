import { describe, expect, it } from 'vitest';
import type { Transaction } from 'frameable-core';
import { describeTransaction, distinctFrom } from '../src';
import { start } from './helpers';

const transaction = (overrides: Partial<Transaction>) =>
  ({
    id: 't',
    kind: 'move',
    phase: 'start',
    initial: start,
    frame: start,
    delta: {},
    modifiers: { shift: false, alt: false, meta: false, ctrl: false },
    source: 'pointer',
    ...overrides,
  }) as Transaction;

describe('describeTransaction', () => {
  it.each<[string, Partial<Transaction>, string | null]>([
    ['stays silent at the start of a drag', {}, null],
    ['clears the region at the start of a pinch', { kind: 'pinch' }, ''],
    ['reports a cancel', { kind: 'pinch', phase: 'cancel' }, 'Canceled'],
    [
      'reports the end of a move',
      { phase: 'end', delta: { x: 5 }, frame: { ...start, x: 15 } },
      'Moved to 15, 10',
    ],
    ['stays silent at the end of a click', { phase: 'end' }, null],
    [
      'reports the end of a skew',
      {
        kind: 'skew',
        phase: 'end',
        delta: { skewX: 12.4 },
        frame: { ...start, skewX: 12.4, skewY: 0 },
      },
      'Skewed to x 12, y 0 degrees',
    ],
  ])('%s', (_, overrides, message) => {
    expect(describeTransaction(transaction(overrides))).toBe(message);
  });
});

describe('distinctFrom', () => {
  it('changes a repeated message, but keeps an empty one empty', () => {
    expect(distinctFrom('Saved', 'Saved')).toBe('Saved\u00a0');
    expect(distinctFrom('Saved\u00a0', 'Saved')).toBe('Saved');
    expect(distinctFrom('', '')).toBe('');
  });
});
