import type { Guide } from 'frameable-core';

export type LabeledGuide = { key: string; guide: Guide; isGap: boolean; label: string | undefined };

function gapLabel({ from, to }: Guide): string | undefined {
  if (from === undefined || to === undefined) return undefined;
  return String(Math.round(Math.abs(to - from) * 10) / 10);
}

export function labelGuides(guides: readonly Guide[]): LabeledGuide[] {
  const unique = new Map<string, LabeledGuide>();
  for (const guide of guides) {
    const { kind = 'align', axis, position, from, to } = guide;
    const key = [kind, axis, position, from, to].join();
    const isGap = kind === 'gap';
    unique.set(key, { key, guide, isGap, label: isGap ? gapLabel(guide) : undefined });
  }
  return [...unique.values()];
}
