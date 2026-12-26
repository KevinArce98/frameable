export type Size = { width: number; height: number };

export type Edges = readonly [left: number, top: number, right: number, bottom: number];

type SizeLimit = Size & { most: number };

type Fit = {
  wanted: Size;
  smallest: Size;
  keepRatio: boolean;
  room: Edges;
  edgesAt: (size: Size) => Edges;
};

export const SIDES = [0, 1, 2, 3] as const;

const TOLERANCE = 1e-9;
const PARALLEL = 1e-12;

function excessOf({ width, height, most }: SizeLimit, size: Size): number {
  return width * size.width + height * size.height - most;
}

function respects(size: Size, limits: readonly SizeLimit[]): boolean {
  return limits.every(
    limit => excessOf(limit, size) <= TOLERANCE * Math.max(1, Math.abs(limit.most))
  );
}

function limitsOf({ edgesAt, room, smallest }: Fit): SizeLimit[] {
  const none = edgesAt({ width: 0, height: 0 });
  const wide = edgesAt({ width: 1, height: 0 });
  const tall = edgesAt({ width: 0, height: 1 });
  const least = edgesAt(smallest);
  return SIDES.map(side => ({
    width: wide[side] - none[side],
    height: tall[side] - none[side],
    most: Math.max(room[side], least[side]) - none[side],
  })).filter(({ most }) => most < Infinity);
}

function closestOn(limit: SizeLimit, size: Size): Size[] {
  const steepness = limit.width ** 2 + limit.height ** 2;
  if (steepness < PARALLEL) return [];
  const step = excessOf(limit, size) / steepness;
  return [{ width: size.width - limit.width * step, height: size.height - limit.height * step }];
}

function whereBothEnd(a: SizeLimit, b: SizeLimit): Size[] {
  const determinant = a.width * b.height - a.height * b.width;
  if (Math.abs(determinant) < PARALLEL) return [];
  return [
    {
      width: (a.most * b.height - a.height * b.most) / determinant,
      height: (a.width * b.most - a.most * b.width) / determinant,
    },
  ];
}

function between(low: number, value: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

function closestSize({ wanted, smallest }: Fit, limits: readonly SizeLimit[]): Size {
  const all = [
    ...limits,
    { width: -1, height: 0, most: -smallest.width },
    { width: 0, height: -1, most: -smallest.height },
    ...(wanted.width === smallest.width ? [{ width: 1, height: 0, most: wanted.width }] : []),
    ...(wanted.height === smallest.height ? [{ width: 0, height: 1, most: wanted.height }] : []),
  ];
  if (respects(wanted, all)) return wanted;
  const distanceTo = ({ width, height }: Size) =>
    Math.hypot(width - wanted.width, height - wanted.height);
  const closest = all
    .flatMap((limit, index) => [
      ...closestOn(limit, wanted),
      ...all.slice(index + 1).flatMap(other => whereBothEnd(limit, other)),
    ])
    .filter(size => respects(size, all))
    .reduce((best, size) => (distanceTo(size) < distanceTo(best) ? size : best), smallest);
  return {
    width: between(smallest.width, closest.width, wanted.width),
    height: between(smallest.height, closest.height, wanted.height),
  };
}

function largestScaled({ wanted, smallest }: Fit, limits: readonly SizeLimit[]): Size {
  const growth = { width: wanted.width - smallest.width, height: wanted.height - smallest.height };
  const shares = limits.map(limit => {
    const needed = limit.width * growth.width + limit.height * growth.height;
    const available = Math.max(-excessOf(limit, smallest), 0);
    return needed > available ? available / needed : 1;
  });
  const share = Math.min(1, ...shares);
  return {
    width: smallest.width + growth.width * share,
    height: smallest.height + growth.height * share,
  };
}

export function sizeThatFits(fit: Fit): Size {
  const limits = limitsOf(fit);
  return fit.keepRatio ? largestScaled(fit, limits) : closestSize(fit, limits);
}
