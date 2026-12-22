export type IdOption<T> = [T] extends [{ id: string }]
  ? { getId?: (item: T) => string }
  : { getId: (item: T) => string };

export function idOf<T>(item: T, getId: ((item: T) => string) | undefined): string {
  return getId?.(item) ?? (item as { id: string }).id;
}
