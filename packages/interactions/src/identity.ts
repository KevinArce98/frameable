export type IdOption<T> = [T] extends [{ id: string }]
  ? { getId?: (item: T) => string }
  : { getId: (item: T) => string };

export function idOf<T>(item: T, getId: ((item: T) => string) | undefined): string {
  const id = getId ? getId(item) : (item as { id?: string } | undefined)?.id;
  if (id === undefined || id === null)
    throw new Error('frameable: an item has no id. Pass the item itself, or a getId option.');
  return id;
}

export type OptionalId<T> = { getId?: ((item: T) => string) | undefined };
