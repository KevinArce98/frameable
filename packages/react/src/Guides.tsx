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
      {labelGuides(guides).map(({ key, guide, isGap, label }) => (
        <div
          key={key}
          aria-hidden="true"
          className={['frameable-guide', isGap && 'frameable-guide--gap', className]
            .filter(Boolean)
            .join(' ')}
          data-frameable-gap={label}
          style={{ ...guideToStyle(guide, options), pointerEvents: 'none' }}
        />
      ))}
    </>
  );
}
