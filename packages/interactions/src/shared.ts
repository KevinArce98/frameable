const PROTOCOL = 1;

export function shared<T extends object>(name: string, create: () => T): T {
  const registry = globalThis as unknown as Record<symbol, T | undefined>;
  return (registry[Symbol.for(`frameable.${name}@${PROTOCOL}`)] ??= create());
}
