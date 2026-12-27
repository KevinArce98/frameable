import { describe, expect, it } from 'vitest';
import { frameDelta } from 'frameable-core';
import type { Frame, SelectionTransaction, Transaction } from 'frameable-core';
import { describeTransaction, distinctFrom } from '../src';

const initial: Frame = { x: 0, y: 0, width: 80, height: 40, rotation: 0 };

type Overrides = Partial<Omit<Transaction, 'initial' | 'frame' | 'delta'>>;

function transaction(overrides: Overrides, change: Partial<Frame> = {}): Transaction {
  const frame = { ...initial, ...change };
  return {
    id: 't',
    kind: 'move',
    phase: 'update',
    initial,
    frame,
    delta: frameDelta(initial, frame),
    modifiers: { shift: false, alt: false, meta: false, ctrl: false },
    source: 'keyboard',
    ...overrides,
  } as Transaction;
}

const size = { width: 100.4, height: 49.8 };
const place = { x: 10.4, y: 19.6 };

describe('describeTransaction', () => {
  it.each<[string, Overrides, Partial<Frame>, string]>([
    [
      'a keyboard move that starts',
      { phase: 'start' },
      {},
      'Moving. Use the arrow keys, Enter to confirm, Escape to cancel.',
    ],
    [
      'a keyboard resize that starts',
      { phase: 'start', kind: 'resize' },
      {},
      'Resizing. Use Alt and the arrow keys, Enter to confirm, Escape to cancel.',
    ],
    [
      'a keyboard rotation that starts',
      { phase: 'start', kind: 'rotate' },
      {},
      'Rotating. Use Command or Control and the bracket keys, Enter to confirm, Escape to cancel.',
    ],
    ['a keyboard move', {}, place, 'x 10, y 20'],
    ['a rounded negative zero', {}, { x: -0.2, y: 3 }, 'x 0, y 3'],
    ['a keyboard resize', { kind: 'resize' }, size, '100 by 50'],
    ['a keyboard rotation', { kind: 'rotate' }, { rotation: 44.7 }, '45 degrees'],
    ['a rotation of one degree', { kind: 'rotate' }, { rotation: -1 }, '-1 degree'],
    ['a keyboard skew', { kind: 'skew' }, { skewX: 12.4, skewY: 0 }, 'x 12, y 0 degrees'],
    ['the end of a move', { phase: 'end' }, place, 'Moved to 10, 20'],
    ['the end of a drag', { phase: 'end', source: 'pointer' }, place, 'Moved to 10, 20'],
    ['the end of a resize', { phase: 'end', kind: 'resize' }, size, 'Resized to 100 by 50'],
    [
      'the end of a flip',
      { phase: 'end', kind: 'resize' },
      { ...size, flipX: true },
      'Resized to 100 by 50, flipped',
    ],
    [
      'the end of a rotation',
      { phase: 'end', kind: 'rotate' },
      { rotation: 45 },
      'Rotated to 45 degrees',
    ],
    [
      'the end of a skew',
      { phase: 'end', kind: 'skew', source: 'pointer' },
      { skewX: 12.4, skewY: 0 },
      'Skewed to x 12, y 0 degrees',
    ],
    ['a pinch that only scales', { phase: 'end', kind: 'pinch' }, size, 'Resized to 100 by 50'],
    [
      'a pinch that moves and turns',
      { phase: 'end', kind: 'pinch' },
      { x: 5, y: 6, rotation: 30 },
      'Moved to 5, 6. Rotated to 30 degrees',
    ],
    [
      'everything that a keyboard transaction changed',
      { phase: 'end', kind: 'rotate' },
      { x: 40, width: 120, rotation: 15 },
      'Moved to 40, 0. Resized to 120 by 40. Rotated to 15 degrees',
    ],
    [
      'only the turn at the end of a rotation with the pointer',
      { phase: 'end', kind: 'rotate', source: 'pointer' },
      { x: 40, rotation: 15 },
      'Rotated to 15 degrees',
    ],
    ['a keyboard transaction without changes', { phase: 'end' }, {}, 'No change'],
    ['a keyboard cancel', { phase: 'cancel' }, {}, 'Canceled'],
    ['a pointer cancel', { phase: 'cancel', source: 'pointer', kind: 'pinch' }, {}, 'Canceled'],
    [
      'nothing, but clears the region, when a pinch starts',
      { phase: 'start', kind: 'pinch' },
      {},
      '',
    ],
  ])('says %s', (_, overrides, change, message) => {
    expect(describeTransaction(transaction(overrides, change))).toBe(message);
  });

  it.each<[string, Overrides, Partial<Frame>]>([
    ['a drag starts', { phase: 'start', source: 'pointer' }, {}],
    ['a drag moves', { source: 'pointer' }, place],
    ['a click ends', { phase: 'end', source: 'pointer' }, {}],
    ['a full turn ends', { phase: 'end', kind: 'rotate', source: 'pointer' }, { rotation: 360 }],
    ['a pinch ends where it started', { phase: 'end', kind: 'pinch' }, { x: 0.2 }],
    ['the app changes a frame', { phase: 'end', source: 'programmatic' }, place],
  ])('is silent when %s', (_, overrides, change) => {
    expect(describeTransaction(transaction(overrides, change))).toBeNull();
  });

  it.each<[string[], string[], SelectionTransaction['phase'], string | null]>([
    [[], ['a', 'b'], 'end', '2 selected'],
    [['a'], [], 'end', 'Nothing selected'],
    [['a'], ['a'], 'end', null],
    [['a'], ['b'], 'update', null],
  ])(
    'says how many items are selected, from %j to %j at %s',
    (before, selected, phase, message) => {
      const change = { kind: 'select', phase, initial: before, selected, marquee: null };
      expect(describeTransaction(change as unknown as SelectionTransaction)).toBe(message);
    }
  );
});

it('changes a repeated message, but keeps an empty one empty', () => {
  expect(distinctFrom('Saved', 'Saved')).toBe('Saved\u00a0');
  expect(distinctFrom('Saved\u00a0', 'Saved')).toBe('Saved');
  expect(distinctFrom('', '')).toBe('');
});
