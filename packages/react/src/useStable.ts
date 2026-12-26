import { useState } from 'react';

export function useStable<T>(next: T, isSame: (a: T, b: T) => boolean): T {
  const [stable, setStable] = useState(next);
  if (isSame(stable, next)) return stable;
  setStable(next);
  return next;
}
