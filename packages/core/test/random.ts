export type Random = (min?: number, max?: number) => number;

export function seededRandom(seed: number): Random {
  let state = seed;
  return (min = 0, max = 1) => {
    state = (state * 48271) % 2147483647;
    return min + (state / 2147483647) * (max - min);
  };
}
