import type { AnyTransaction } from 'frameable-core';
import { IDLE_HISTORY, createHistory } from 'frameable-interactions';
import { computed, shallowRef, toValue } from 'vue';
import type { ComputedRef, MaybeRefOrGetter } from 'vue';
import type { HistoryOptions } from 'frameable-interactions';
import type { Complete } from './complete';

export type UseHistoryOptions<Value> = {
  value: MaybeRefOrGetter<Value>;
  onChange: (value: Value) => void;
  limit?: MaybeRefOrGetter<number | undefined>;
};

export type UseHistoryResult = {
  canUndo: ComputedRef<boolean>;
  canRedo: ComputedRef<boolean>;
  undo: () => void;
  redo: () => void;
  record: () => void;
  clear: () => void;
  onTransaction: (transaction: AnyTransaction) => void;
};

export function useHistory<Value>(options: UseHistoryOptions<Value>): UseHistoryResult {
  const state = shallowRef(IDLE_HISTORY);
  const history = createHistory<Value>({
    options: (): Complete<HistoryOptions<Value>> => ({
      value: toValue(options.value),
      onChange: options.onChange,
      limit: toValue(options.limit),
    }),
    setState: next => {
      state.value = next;
    },
  });
  return {
    ...history,
    canUndo: computed(() => state.value.canUndo),
    canRedo: computed(() => state.value.canRedo),
  };
}
