import {
  guideToStyle as guideToNumbers,
  toStyle as frameToNumbers,
  toWarpedStyle as warpToNumbers,
} from 'frameable-core';
import type { Frame, Guide, GuideStyleOptions, Warp } from 'frameable-core';
import type { CSSProperties } from 'vue';

export type FrameStyle = CSSProperties;

export type GuideStyle = CSSProperties;

export function withPixels(style: Record<string, string | number>): CSSProperties {
  return Object.fromEntries(
    Object.entries(style).map(([name, value]) => [
      name,
      typeof value === 'number' ? `${value}px` : value,
    ])
  );
}

export function toStyle(frame: Frame): CSSProperties {
  return withPixels(frameToNumbers(frame));
}

export function toWarpedStyle(frame: Frame, warp?: Warp): CSSProperties {
  return withPixels(warpToNumbers(frame, warp));
}

export function guideToStyle(guide: Guide, options?: GuideStyleOptions): CSSProperties {
  return withPixels(guideToNumbers(guide, options));
}
