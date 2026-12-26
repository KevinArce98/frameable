'use client';
import { guideToStyle } from 'frameable-core';
import type { Frame, Guide } from 'frameable-core';
import { labelGuides } from 'frameable-interactions';

export type GuidesProps = {
  guides: readonly Guide[];
  zoom?: number;
  bounds?: Frame;
  className?: string;
};

export function Guides({ guides, zoom = 1, bounds, className }: GuidesProps) {
  const options = { thickness: 1 / zoom, ...(bounds ? { bounds } : {}) };
  return (
    <>
      {labelGuides(guides).map(({ key, guide, modifier, measure }) => (
        <div
          key={key}
          aria-hidden="true"
          className={['frameable-guide', modifier, className].filter(Boolean).join(' ')}
          {...measure}
          style={{ ...guideToStyle(guide, options), pointerEvents: 'none' }}
        />
      ))}
    </>
  );
}
