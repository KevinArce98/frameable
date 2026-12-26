import { framesEqual } from 'frameable-core/internal';
import type { AnyTransaction, GroupTransaction, Warp } from 'frameable-core';
import { createPendingWrite } from './pendingWrite';

export type HistoryOptions<Value> = {
  value: Value;
  onChange: (value: Value) => void;
  limit?: number | undefined;
};

export type HistoryState = { canUndo: boolean; canRedo: boolean };

export type HistoryInteractions = {
  undo: () => void;
  redo: () => void;
  record: () => void;
  clear: () => void;
  onTransaction: (transaction: AnyTransaction) => void;
};

type HistoryHost<Value> = {
  options: () => HistoryOptions<Value>;
  setState: (state: HistoryState) => void;
};

type LiveStep<Value> = { ids: Set<string>; before: Value; hasChanged: boolean };

export const IDLE_HISTORY: HistoryState = { canUndo: false, canRedo: false };

const DEFAULT_LIMIT = 100;

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function sameWarp(a: Warp, b: Warp): boolean {
  return (['nw', 'ne', 'se', 'sw'] as const).every(
    corner =>
      (a[corner]?.x ?? 0) === (b[corner]?.x ?? 0) && (a[corner]?.y ?? 0) === (b[corner]?.y ?? 0)
  );
}

function changesSomething(transaction: AnyTransaction): boolean {
  switch (transaction.kind) {
    case 'select':
      return !sameList(transaction.initial, transaction.selected);
    case 'sort': {
      const { from, to } = transaction;
      return from.list !== to.list || from.index !== to.index;
    }
    case 'warp':
      return !sameWarp(transaction.initial, transaction.warp);
    default: {
      const changes = (transaction as Partial<GroupTransaction>).members ?? [transaction];
      return changes.some(({ initial, frame }) => !framesEqual(initial, frame));
    }
  }
}

export function createHistory<Value>({
  options,
  setState,
}: HistoryHost<Value>): HistoryInteractions {
  let past: Value[] = [];
  let future: Value[] = [];
  let live: LiveStep<Value> | null = null;
  let settled: { before: Value; event: Event | undefined } | null = null;
  const pendingWrite = createPendingWrite<Value, { value: Value }>();

  const current = (): Value => {
    const { value } = options();
    const pending = pendingWrite.read(value);
    return pending ? pending.value : value;
  };

  const expect = (value: Value) => pendingWrite.remember(options().value, { value });

  const report = () => setState({ canUndo: past.length > 0, canRedo: future.length > 0 });

  const push = (before: Value) => {
    const { limit = DEFAULT_LIMIT } = options();
    const isRecorded = past.length > 0 && past.at(-1) === before;
    if (!isRecorded) past = [...past, before].slice(-Math.max(limit, 1));
    future = [];
    report();
  };

  const restore = (value: Value) => {
    expect(value);
    options().onChange(value);
    report();
  };

  const undo = () => {
    if (live || past.length === 0) return;
    const [previous] = past.splice(-1) as [Value];
    future.push(current());
    restore(previous);
  };

  const redo = () => {
    if (live || future.length === 0) return;
    const [next] = future.splice(-1) as [Value];
    past.push(current());
    restore(next);
  };

  const valueBefore = () =>
    settled && settled.event === window.event ? settled.before : current();

  const record = () => {
    if (live) live.hasChanged = true;
    else push(valueBefore());
  };

  const clear = () => {
    past = [];
    future = [];
    live = null;
    settled = null;
    report();
  };

  const rememberUntilRendered = (before: Value) => {
    const latest = { before, event: window.event };
    settled = latest;
    queueMicrotask(() => {
      if (settled === latest) settled = null;
    });
  };

  const settle = (step: LiveStep<Value>) => {
    live = null;
    if (step.hasChanged) push(step.before);
    else expect(step.before);
    rememberUntilRendered(step.before);
  };

  const begin = (id: string) => {
    live ??= { ids: new Set(), before: valueBefore(), hasChanged: false };
    live.ids.add(id);
  };

  const onTransaction = (transaction: AnyTransaction) => {
    const { id, phase } = transaction;
    if (phase === 'start') return begin(id);
    if (phase === 'update' || !live?.ids.delete(id)) return;
    if (phase === 'end' && changesSomething(transaction)) live.hasChanged = true;
    if (live.ids.size === 0) settle(live);
  };

  return { undo, redo, record, clear, onTransaction };
}
