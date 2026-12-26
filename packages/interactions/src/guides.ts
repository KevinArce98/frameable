import type { Guide } from 'frameable-core';

type Measure = { 'data-frameable-gap'?: string; 'data-frameable-size'?: string };

export type LabeledGuide = {
  key: string;
  guide: Guide;
  modifier: string | null;
  measure: Measure;
};

function measureOf({ kind, from, to }: Guide): Measure {
  if (from === undefined || to === undefined) return {};
  const length = String(Math.round(Math.abs(to - from) * 10) / 10);
  if (kind === 'gap') return { 'data-frameable-gap': length };
  return kind === 'size' ? { 'data-frameable-size': length } : {};
}

export function labelGuides(guides: readonly Guide[]): LabeledGuide[] {
  const unique = new Map<string, LabeledGuide>();
  for (const guide of guides) {
    const { kind = 'align', axis, position, from, to } = guide;
    const key = [kind, axis, position, from, to].join();
    const modifier = kind === 'align' ? null : `frameable-guide--${kind}`;
    unique.set(key, { key, guide, modifier, measure: measureOf(guide) });
  }
  return [...unique.values()];
}
