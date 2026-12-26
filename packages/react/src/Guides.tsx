'use client';
import { guideToStyle } from 'frameable-core';
import type { Frame, Guide } from 'frameable-core';
import { labelGuides } from 'frameable-interactions';
import type { FormatLength } from 'frameable-interactions';

export type GuidesProps = {
  guides: readonly Guide[];
  zoom?: number | undefined;
  bounds?: Frame | undefined;
  className?: string | undefined;
  formatLength?: FormatLength | undefined;
};

export function Guides({ guides, zoom = 1, bounds, className, formatLength }: GuidesProps) {
  const options = { thickness: 1 / zoom, ...(bounds ? { bounds } : {}) };
  return (
    <>
      {labelGuides(guides, formatLength).map(({ key, guide, modifier, measure }) => (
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
