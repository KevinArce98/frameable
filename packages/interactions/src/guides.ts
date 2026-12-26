import type { Guide } from 'frameable-core';

type Measure = { 'data-frameable-gap'?: string; 'data-frameable-size'?: string };

export type LabeledGuide = {
  key: string;
  guide: Guide;
  modifier: string | null;
  measure: Measure;
};

export type FormatLength = (length: number, guide: Guide) => string;

const roundedLength: FormatLength = length => String(Math.round(length * 10) / 10);

function measureOf(guide: Guide, format: FormatLength): Measure {
  const { kind, from, to } = guide;
  if (from === undefined || to === undefined) return {};
  const length = format(Math.abs(to - from), guide);
  if (kind === 'gap') return { 'data-frameable-gap': length };
  return kind === 'size' ? { 'data-frameable-size': length } : {};
}

export function labelGuides(
  guides: readonly Guide[],
  format: FormatLength = roundedLength
): LabeledGuide[] {
  const unique = new Map<string, LabeledGuide>();
  for (const guide of guides) {
    const { kind = 'align', axis, position, from, to } = guide;
    const key = [kind, axis, position, from, to].join();
    const modifier = kind === 'align' ? null : `frameable-guide--${kind}`;
    unique.set(key, { key, guide, modifier, measure: measureOf(guide, format) });
  }
  return [...unique.values()];
}
