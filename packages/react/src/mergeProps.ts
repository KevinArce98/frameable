import type { HTMLAttributes } from 'react';

export type UserProps = HTMLAttributes<Element>;

export type NoProps = Record<never, never>;

export type MergedProps<P, Own> = Omit<P, keyof Own> & Own;

type Handler = (event: unknown) => void;

const isHandler = (value: unknown): value is Handler => typeof value === 'function';

function mergeValue(name: string, theirs: unknown, own: unknown): unknown {
  if (own === undefined || theirs === undefined) return theirs ?? own;
  if (name === 'style') return { ...(theirs as object), ...(own as object) };
  if (isHandler(own)) {
    if (!isHandler(theirs)) return own;
    return (event: unknown) => {
      theirs(event);
      own(event);
    };
  }
  return name.startsWith('data-frameable') ? own : theirs;
}

export function mergeProps<P extends object, Own extends object>(
  userProps: P | undefined,
  own: Own
): MergedProps<P, Own> {
  const merged: Record<string, unknown> = Object.fromEntries(Object.entries(own));
  for (const [name, value] of Object.entries(userProps ?? {}))
    merged[name] = mergeValue(name, value, merged[name]);
  return merged as MergedProps<P, Own>;
}
