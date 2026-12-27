import { center } from './geometry';
import { isSkewed, shearVector } from './shear';
import type { Frame, Guide } from './types';

export type FrameStyle = {
  position: 'absolute';
  left: number;
  top: number;
  width: number;
  height: number;
  transform: string;
  transformOrigin: string;
};

function transformOf({ rotation, skewX = 0, skewY = 0 }: Frame): string {
  const turn = rotation === 0 ? '' : `rotate(${rotation}deg)`;
  const slant = skewX === 0 && skewY === 0 ? '' : `skew(${skewX}deg, ${skewY}deg)`;
  return [turn, slant].filter(Boolean).join(' ') || 'none';
}

export function toStyle(frame: Frame): FrameStyle {
  return {
    position: 'absolute',
    left: frame.x,
    top: frame.y,
    width: frame.width,
    height: frame.height,
    transform: transformOf(frame),
    transformOrigin: 'center',
  };
}

export function toFlipTransform({ flipX, flipY }: Frame): string {
  return flipX || flipY ? `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})` : 'none';
}

export function toSVGTransform(frame: Frame): string {
  const c = center(frame);
  const turn = frame.rotation === 0 ? '' : `rotate(${frame.rotation} ${c.x} ${c.y})`;
  if (!isSkewed(frame)) return turn;
  const { y: b } = shearVector(frame, { x: 1, y: 0 });
  const { x: a } = shearVector(frame, { x: 0, y: 1 });
  return `${turn} matrix(1 ${b} ${a} 1 ${-a * c.y} ${-b * c.x})`.trim();
}

export type GuideStyle = {
  position: 'absolute';
  left: number;
  top: number;
  width: number | '100%';
  height: number | '100%';
};

export type GuideStyleOptions = { thickness?: number | undefined; bounds?: Frame | undefined };

export function guideToStyle(
  guide: Guide,
  { thickness = 1, bounds }: GuideStyleOptions = {}
): GuideStyle {
  const isMeasure = guide.kind === 'gap' || guide.kind === 'size';
  const horizontal = (guide.axis === 'x') === isMeasure;
  const boundsStart = horizontal ? bounds?.x : bounds?.y;
  const boundsEnd = bounds && (horizontal ? bounds.x + bounds.width : bounds.y + bounds.height);
  const start = guide.from ?? boundsStart ?? 0;
  const end = guide.to ?? boundsEnd;
  const length = end === undefined ? '100%' : end - start;
  const edge = guide.position - thickness / 2;
  return horizontal
    ? { position: 'absolute', left: start, top: edge, width: length, height: thickness }
    : { position: 'absolute', left: edge, top: start, width: thickness, height: length };
}
