export type PendingWrite<Source, Value> = {
  remember: (source: Source, value: Value) => void;
  read: (source: Source) => Value | null;
};

export function createPendingWrite<Source, Value>(): PendingWrite<Source, Value> {
  let pending: { source: Source; value: Value } | null = null;
  return {
    remember: (source, value) => {
      const write = { source, value };
      pending = write;
      queueMicrotask(() => {
        if (pending === write) pending = null;
      });
    },
    read: source => (pending?.source === source ? pending.value : null),
  };
}
