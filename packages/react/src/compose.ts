export function compose<E>(
  user: ((event: E) => void) | undefined,
  ours: (event: E) => void
): (event: E) => void {
  return event => {
    user?.(event);
    ours(event);
  };
}
