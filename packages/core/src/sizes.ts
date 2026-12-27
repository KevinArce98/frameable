import { HANDLE_DIRECTION, aabb, resizeAround } from './geometry';
import { isSkewed } from './shear';
import { anchorFor, lockedRatio } from './snap';
import type { Frame, Guide, SnapContext, Snapper } from './types';

type Side = 'width' | 'height';

type Match = { size: number; reference: Frame };

function closestMatch(
  frames: readonly Frame[],
  side: Side,
  size: number,
  reach: number
): Match | null {
  let best: Match | null = null;
  for (const reference of frames) {
    const distance = Math.abs(reference[side] - size);
    if (!(distance <= reach) || reference[side] === 0) continue;
    if (!best || distance < Math.abs(best.size - size)) best = { size: reference[side], reference };
  }
  return best;
}

function guideAlong(frame: Frame, side: Side): Guide[] {
  if (frame.rotation % 90 !== 0 || isSkewed(frame)) return [];
  const { x, y, width, height } = aabb(frame);
  const isHorizontal = (side === 'width') === (frame.rotation % 180 === 0);
  return isHorizontal
    ? [{ axis: 'x', position: y + height / 2, from: x, to: x + width, kind: 'size' }]
    : [{ axis: 'y', position: x + width / 2, from: y, to: y + height, kind: 'size' }];
}

function closerOf(candidate: Frame, width: Match | null, height: Match | null): Side {
  if (!width || !height) return width ? 'width' : 'height';
  const changeOf = (match: Match, side: Side) => Math.abs(match.size - candidate[side]);
  return changeOf(width, 'width') <= changeOf(height, 'height') ? 'width' : 'height';
}

function matchesFor(frames: readonly Frame[], candidate: Frame, ctx: SnapContext) {
  const [hx, hy] = ctx.handle ? HANDLE_DIRECTION[ctx.handle] : [1, 1];
  const growsBothWays = !ctx.handle || ctx.modifiers?.alt;
  const reach = ctx.threshold * (growsBothWays ? 2 : 1);
  const origin = ctx.unsnapped ?? candidate;
  const width = hx === 0 ? null : closestMatch(frames, 'width', origin.width, reach);
  const height = hy === 0 ? null : closestMatch(frames, 'height', origin.height, reach);
  if (!lockedRatio(ctx)) return { width, height };
  const closer = closerOf(origin, width, height);
  return { width: closer === 'width' ? width : null, height: closer === 'height' ? height : null };
}

export function snapToSizes(frames: readonly Frame[]): Snapper {
  return (candidate, ctx) => {
    if (ctx.kind !== 'resize' || ctx.source === 'keyboard') return null;
    const matches = matchesFor(frames, candidate, ctx);
    if (!matches.width && !matches.height) return null;
    const ratio = lockedRatio(ctx);
    let width = matches.width?.size ?? candidate.width;
    let height = matches.height?.size ?? candidate.height;
    if (ratio && matches.width) height = width / ratio;
    else if (ratio) width = height * ratio;
    const anchor = ctx.handle ? anchorFor(ctx.handle, ctx) : ([0, 0] as const);
    const frame = resizeAround(candidate, anchor, width, height);
    const guidesOf = (side: Side) => {
      const reference = matches[side]?.reference;
      if (!reference) return [];
      const guides = [frame, reference].flatMap(shown => guideAlong(shown, side));
      return guides.map(guide => ({ ...guide, frames: [reference] }));
    };
    return { frame, guides: [...guidesOf('width'), ...guidesOf('height')] };
  };
}
