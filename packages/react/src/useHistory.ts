'use client';
import type { AnyTransaction } from 'frameable-core';
import { IDLE_HISTORY, createHistory } from 'frameable-interactions';
import { useMemo, useState } from 'react';
import { useLatest } from './useLatest';

export type UseHistoryOptions<Value> = {
  value: Value;
  onChange: (value: Value) => void;
  limit?: number | undefined;
};

export type UseHistoryResult = {
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  record: () => void;
  clear: () => void;
  onTransaction: (transaction: AnyTransaction) => void;
};

export function useHistory<Value>(options: UseHistoryOptions<Value>): UseHistoryResult {
  const latest = useLatest(options);
  const [state, setState] = useState(IDLE_HISTORY);
  const [history] = useState(() => createHistory({ options: () => latest.current, setState }));
  return useMemo(() => ({ ...state, ...history }), [state, history]);
}
