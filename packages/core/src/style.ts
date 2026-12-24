import { center } from './geometry';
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

export function toStyle(frame: Frame): FrameStyle {
  return {
    position: 'absolute',
    left: frame.x,
    top: frame.y,
    width: frame.width,
    height: frame.height,
    transform: frame.rotation === 0 ? 'none' : `rotate(${frame.rotation}deg)`,
    transformOrigin: 'center',
  };
}

export function toFlipTransform({ flipX, flipY }: Frame): string {
  return flipX || flipY ? `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})` : 'none';
}

export function toSVGTransform(frame: Frame): string {
  if (frame.rotation === 0) return '';
  const c = center(frame);
  return `rotate(${frame.rotation} ${c.x} ${c.y})`;
}

export type GuideStyle = {
  position: 'absolute';
  left: number;
  top: number;
  width: number | '100%';
  height: number | '100%';
};

export type GuideStyleOptions = { thickness?: number; bounds?: Frame };

export function guideToStyle(
  guide: Guide,
  { thickness = 1, bounds }: GuideStyleOptions = {}
): GuideStyle {
  const horizontal = (guide.axis === 'x') === (guide.kind === 'gap');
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
