import { beforeEach, expect, it } from 'vitest';
import type { AnyTransaction, Frame } from 'frameable-core';
import { createHistory } from '../src';
import type { HistoryInteractions, HistoryState } from '../src';
import { start } from './helpers';

type Phase = AnyTransaction['phase'];

const NO_MODIFIERS = { shift: false, alt: false, meta: false, ctrl: false };

let rendered: Frame;
let written: Frame;
let state: HistoryState;
let history: HistoryInteractions;
let limit: number | undefined;

const at = (x: number): Frame => ({ ...start, x });
const render = () => {
  rendered = written;
};
const write = (x: number) => {
  written = at(x);
};

const send = (phase: Phase, frame: Frame, initial = at(0), id = 'a') =>
  history.onTransaction({
    id,
    kind: 'move',
    phase,
    initial,
    frame,
    delta: {},
    modifiers: NO_MODIFIERS,
    source: 'pointer',
  });

const drag = async (from: number, to: number) => {
  send('start', at(from), at(from));
  write(to);
  send('update', at(to), at(from));
  render();
  send('end', at(to), at(from));
  await Promise.resolve();
};

beforeEach(() => {
  rendered = written = at(0);
  state = { canUndo: false, canRedo: false };
  limit = undefined;
  history = createHistory<Frame>({
    options: () => ({
      value: rendered,
      limit,
      onChange: value => {
        written = value;
      },
    }),
    setState: next => {
      state = next;
    },
  });
});

it('undoes and redoes one step per transaction', async () => {
  await drag(0, 10);
  await drag(10, 20);
  expect(state).toEqual({ canUndo: true, canRedo: false });
  history.undo();
  render();
  expect(rendered.x).toBe(10);
  history.undo();
  render();
  expect(rendered.x).toBe(0);
  expect(state).toEqual({ canUndo: false, canRedo: true });
  history.undo();
  history.redo();
  render();
  history.redo();
  render();
  expect(rendered.x).toBe(20);
  expect(state).toEqual({ canUndo: true, canRedo: false });
});

it('undoes twice before the value is rendered', async () => {
  await drag(0, 10);
  await drag(10, 20);
  history.undo();
  history.undo();
  render();
  expect(rendered.x).toBe(0);
  history.redo();
  history.redo();
  render();
  expect(rendered.x).toBe(20);
});

it('drops what could be redone after a new change', async () => {
  await drag(0, 10);
  history.undo();
  render();
  await drag(0, 30);
  expect(state).toEqual({ canUndo: true, canRedo: false });
});

it('ignores canceled and empty transactions', () => {
  send('start', at(0));
  send('cancel', at(0));
  send('start', at(0));
  send('end', at(0));
  expect(state.canUndo).toBe(false);
});

it.each(['before', 'after'])(
  'starts a pinch from the value before the drag it takes over, %s it renders',
  moment => {
    send('start', at(0));
    write(10);
    send('update', at(10));
    render();
    write(0);
    if (moment === 'after') render();
    send('cancel', at(0));
    write(10);
    if (moment === 'after') render();
    send('start', at(10), at(0), 'pinch');
    write(40);
    render();
    send('end', at(40), at(0), 'pinch');
    history.undo();
    render();
    expect(rendered.x).toBe(0);
    expect(state.canUndo).toBe(false);
  }
);

it('forgets a canceled transaction after the task', async () => {
  send('start', at(0));
  send('cancel', at(0));
  await Promise.resolve();
  write(5);
  render();
  await drag(5, 9);
  history.undo();
  expect(written.x).toBe(5);
});

it('joins overlapping transactions in one step and waits for them', () => {
  send('start', at(0), at(0), 'a');
  write(10);
  render();
  send('start', at(10), at(10), 'b');
  send('end', at(10), at(0), 'a');
  history.undo();
  expect(written.x).toBe(10);
  write(20);
  render();
  send('end', at(20), at(10), 'b');
  history.undo();
  render();
  expect(rendered.x).toBe(0);
  expect(state.canUndo).toBe(false);
});

it('joins a change made as soon as a drag ends, before its last value is rendered', async () => {
  send('start', at(0));
  write(17);
  send('update', at(17));
  render();
  write(43);
  send('end', at(43));
  send('start', at(43), at(43), 'b');
  write(40);
  send('end', at(40), at(43), 'b');
  history.record();
  await Promise.resolve();
  render();
  history.undo();
  render();
  expect(rendered.x).toBe(0);
  expect(state.canUndo).toBe(false);
});

it('joins changes made before a render in one step', () => {
  for (const x of [10, 20]) {
    send('start', at(0));
    write(x);
    send('end', at(x));
  }
  render();
  history.undo();
  render();
  expect(rendered.x).toBe(0);
  expect(state.canUndo).toBe(false);
});

it('records changes without a transaction, also during one', () => {
  history.record();
  write(7);
  render();
  expect(state.canUndo).toBe(true);
  send('start', at(7), at(7));
  history.record();
  write(8);
  render();
  send('cancel', at(7), at(7));
  history.undo();
  render();
  expect(rendered.x).toBe(7);
  history.undo();
  expect(written.x).toBe(0);
});

it('keeps the last steps up to the limit', async () => {
  limit = 2;
  await drag(0, 10);
  await drag(10, 20);
  await drag(20, 30);
  history.undo();
  history.undo();
  history.undo();
  expect(written.x).toBe(10);
});

it('clears both directions', async () => {
  await drag(0, 10);
  await drag(10, 20);
  history.undo();
  render();
  history.clear();
  expect(state).toEqual({ canUndo: false, canRedo: false });
  history.redo();
  expect(written.x).toBe(10);
});

it('tells changes apart for every kind of transaction', () => {
  const base = { id: 'a', phase: 'end', modifiers: NO_MODIFIERS, source: 'pointer' } as const;
  const lists = { label: '', itemId: 'i', initial: [], lists: [], frame: null };
  const first = { list: 'l', index: 0 };
  const select = { ...base, kind: 'select', marquee: null, initial: ['x'] } as const;
  const warp = { ...base, kind: 'warp', corner: 'nw', initial: {} } as const;
  const group = { ...base, kind: 'move', initial: start, frame: start, delta: {} } as const;
  const member = { id: 'm', initial: at(0), frame: at(0) };
  const records = (transaction: AnyTransaction) => {
    history.clear();
    history.onTransaction({ ...transaction, phase: 'start' });
    history.onTransaction(transaction);
    return state.canUndo;
  };
  expect(records({ ...select, selected: ['x'] })).toBe(false);
  expect(records({ ...select, selected: ['y'] })).toBe(true);
  expect(records({ ...base, ...lists, kind: 'sort', from: first, to: { ...first } })).toBe(false);
  expect(
    records({ ...base, ...lists, kind: 'sort', from: first, to: { list: 'l', index: 1 } })
  ).toBe(true);
  expect(records({ ...warp, warp: { nw: { x: 0, y: 0 } } })).toBe(false);
  expect(records({ ...warp, warp: { nw: { x: 0.1, y: 0 } } })).toBe(true);
  const groupOf = (frame: Frame) =>
    ({ ...group, members: [member, { ...member, frame }] }) as AnyTransaction;
  expect(records(groupOf(at(0)))).toBe(false);
  expect(records(groupOf(at(1)))).toBe(true);
});
