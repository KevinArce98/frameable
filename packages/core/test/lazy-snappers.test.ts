import { expect, it } from 'vitest';
import { snapToFrames, snapToRotation, snapToSpacing } from '../src';
import type { Frame, SnapContext, Snapper } from '../src';

function countingFrames() {
  let reads = 0;
  const frame = {
    x: 0,
    y: 0,
    width: 50,
    height: 50,
    get rotation() {
      reads += 1;
      return 0;
    },
  };
  return { frames: [frame], reads: () => reads };
}

const candidate: Frame = { x: 52, y: 0, width: 50, height: 50, rotation: 2 };

it.each<[string, (frames: Frame[]) => Snapper, SnapContext['kind']]>([
  ['snapToFrames', frames => snapToFrames(frames), 'move'],
  ['snapToSpacing', snapToSpacing, 'move'],
  ['snapToRotation', frames => snapToRotation(frames), 'rotate'],
])('%s reads the frames once, when it is first used', (_, create, kind) => {
  const { frames, reads } = countingFrames();
  const snap = create(frames);
  expect(reads()).toBe(0);
  snap(candidate, { kind, threshold: 4 });
  const afterFirstUse = reads();
  expect(afterFirstUse).toBeGreaterThan(0);
  snap(candidate, { kind, threshold: 4 });
  expect(reads()).toBe(afterFirstUse);
});
