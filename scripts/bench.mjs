import { performance } from 'node:perf_hooks';
import {
  alignFrames,
  applyToGroup,
  arrangeFrames,
  avoidFrames,
  distributeFrames,
  groupBounds,
  marqueeFrame,
  runSnappers,
  selectInMarquee,
  snapToFrames,
  snapToSizes,
  snapToSpacing,
  sortPositionAt,
  sortTargets,
} from '../packages/core/dist/index.js';

const COUNTS = [100, 1_000, 10_000];
const RUNS = 25;

const framesFor = count =>
  Array.from({ length: count }, (_, index) => ({
    x: (index % 100) * 60,
    y: Math.floor(index / 100) * 60,
    width: 40,
    height: 40,
    rotation: index % 5 === 0 ? 30 : 0,
  }));

const candidate = { x: 1003, y: 5, width: 40, height: 40, rotation: 0 };
const context = { kind: 'move', threshold: 4, source: 'pointer', initial: candidate };

const each = {
  'build snapToFrames and snap': frames => () =>
    runSnappers(candidate, snapToFrames(frames), context),
  'snapToFrames, one step': frames => {
    const snapper = snapToFrames(frames);
    return () => runSnappers(candidate, snapper, context);
  },
  'snapToSpacing, one step': frames => {
    const snapper = snapToSpacing(frames);
    return () => runSnappers(candidate, snapper, context);
  },
  'snapToSizes, one step': frames => {
    const snapper = snapToSizes(frames);
    const resizing = { ...context, kind: 'resize', handle: 'se' };
    return () => runSnappers(candidate, snapper, resizing);
  },
  selectInMarquee: frames => {
    const items = frames.map((frame, id) => ({ id: String(id), frame }));
    const marquee = marqueeFrame({ x: 0, y: 0 }, { x: 3000, y: 3000 });
    return () => selectInMarquee(items, marquee, ({ frame }) => frame);
  },
  groupBounds: frames => () => groupBounds(frames),
  'groupBounds, turned': frames => () => groupBounds(frames, 20),
  applyToGroup: frames => {
    const from = groupBounds(frames);
    const to = { ...from, width: from.width * 1.1, height: from.height * 1.1, rotation: 5 };
    return () => applyToGroup(frames, from, to);
  },
  alignFrames: frames => () => alignFrames(frames, 'left'),
  distributeFrames: frames => () => distributeFrames(frames, 'x'),
  avoidFrames: frames => () => avoidFrames(candidate, frames),
  arrangeFrames: frames => () => arrangeFrames(frames, { columns: 10, gap: 8 }),
  'sortTargets and sortPositionAt': frames => {
    const items = frames.map((_, id) => ({ id }));
    return () => {
      const targets = sortTargets([{ id: 'list', items }], ({ id }) => frames[id]);
      return sortPositionAt({ x: 100, y: 100 }, targets, { list: 'list', index: 0 });
    };
  },
};

function medianTime(run) {
  for (let warmUp = 0; warmUp < 5; warmUp += 1) run();
  const times = Array.from({ length: RUNS }, () => {
    const startedAt = performance.now();
    run();
    return performance.now() - startedAt;
  });
  return times.sort((a, b) => a - b)[Math.floor(RUNS / 2)];
}

const rows = Object.entries(each).map(([name, prepare]) => [
  name,
  ...COUNTS.map(count => medianTime(prepare(framesFor(count))).toFixed(3)),
]);
const header = ['milliseconds per call', ...COUNTS.map(count => `${count} frames`)];
for (const [name, ...times] of [header, ...rows])
  console.log(name.padEnd(34) + times.map(time => time.padStart(14)).join(''));
