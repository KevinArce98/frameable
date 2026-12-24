<div align="center">

<a href="https://kevinarce98.github.io/frameable/">
  <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/logo.svg" alt="frameable" width="88" />
</a>

# frameable-core

**The math behind frameable.**<br />
Pure functions to move, resize, rotate, snap, group and align frames.

[**Live demo**](https://kevinarce98.github.io/frameable/) &nbsp;&nbsp; [**React**](https://github.com/KevinArce98/frameable/tree/main/packages/react) &nbsp;&nbsp; [**Vue**](https://github.com/KevinArce98/frameable/tree/main/packages/vue)

</div>

Framework-agnostic math for dragging, resizing and rotating frames on a 2D surface. No React, no DOM, no dependencies. 11.0 kB min+gzip, tree-shakeable.

This is the engine behind [`frameable`](https://www.npmjs.com/package/frameable). Use it directly to build bindings for other frameworks or vanilla JS, or to precompute layouts on the server.

```bash
npm i frameable-core
```

## Frame

All values are in surface units, never screen pixels.

```ts
type Frame = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  flipX?: boolean;
  flipY?: boolean;
  skewX?: number;
  skewY?: number;
};
```

`x` and `y` are the top-left corner before rotation. `rotation` is in degrees, clockwise, around the center. `skewX` and `skewY` are optional, in degrees, and apply before the rotation. `flipX` and `flipY` say that the content is mirrored: they do not change the box, `toStyle` ignores them and `toFlipTransform(frame)` returns the transform for the content.

## Operations

```ts
import { move, pinch, resize, rotate, rotationFromPointer } from 'frameable-core';

move(frame, { x: 10, y: 0 }, { axisLock: true });

resize(frame, { handle: 'se', delta: { x: 24, y: 12 }, preserveAspect: true, minWidth: 40 });

rotate(frame, { to: 47, step: 15 });

rotationFromPointer(initialFrame, startPoint, currentPoint);

pinch(frame, [fingerA, fingerB], [movedA, movedB], { minWidth: 40, bounds });
```

`resize` keeps the handle opposite to the one being dragged fixed in surface space, for any rotation. `fromCenter: true` keeps the center fixed instead. `bounds` takes a `Frame` and stops the dragged edge there instead of shifting the frame. `flip: true` mirrors the frame when the handle goes past the opposite edge, and `mirroredHandle(handle, before, after)` tells which handle the pointer holds then.

`rotate` also takes `bounds`: the frame turns around its center, is pushed back inside, and stops at the closest angle that fits. `pinch` applies the move, uniform scale and rotation of two fingers, within the same `Constraints` as the hooks.

## Skew and warp

```ts
import { moveCorner, skew, toWarpedStyle, warpedBounds, warpedCorners } from 'frameable-core';

skew(frame, { handle: 'n', delta: { x: 20, y: 0 }, step: 15, bounds });

const warp = moveCorner(frame, {}, 'ne', { x: -20, y: 10 });
warpedCorners(frame, warp);
warpedBounds(frame, warp);
toWarpedStyle(frame, warp);
```

`skew` slants the frame from one edge and keeps the opposite edge in place. A `Warp` holds how far each corner is from the frame, as a fraction of its size, so it stays valid when the frame changes. `moveCorner` stops before the shape folds. `toWarpedStyle` adds a `matrix3d` to the transform of `toStyle`.

## Sorting

```ts
import { arrangeFrames, moveItem, sortPositionAt, sortTargets } from 'frameable-core';

const targets = sortTargets(lists, item => item.frame);
const to = sortPositionAt(center(draggedFrame), targets, from);
const next = moveItem(lists, from, to);

arrangeFrames(sizes, { x: 0, y: 0, columns: 3, gap: 8 });
```

A position is `{ list, index }`. `sortTargets` takes a snapshot of the lists and `sortPositionAt` finds the position for a point in it. `nextSortPosition` does the same for an arrow key. `arrangeFrames` lays out sizes in a column, a grid, or a row with `columns: Infinity`.

## Inertia

```ts
import { addSample, glideFrom, glideOffset, velocityAt } from 'frameable-core';

samples = addSample(samples, { x: 300, y: 140, time: performance.now() });
const glide = glideFrom(velocityAt(samples, performance.now()), { timeConstant: 200 });
const offset = glide && glideOffset(glide, elapsedMilliseconds);
```

`glideFrom` returns `null` when the pointer was too slow. Otherwise `glide.offset` is the distance to the resting point and `glide.duration` the time to get there.

## Coordinate systems

```ts
import { fromViewport, multiply, screenToSurface, screenDeltaToSurface } from 'frameable-core';

const matrix = fromViewport({ zoom: 2, pan: { x: 100, y: 40 } });
screenToSurface({ x: 300, y: 140 }, matrix);
screenDeltaToSurface({ x: 10, y: 10 }, matrix);
```

Matrices compose with `multiply`, so an outer CSS scale and an inner viewport resolve through one call.

```ts
import {
  clampViewport,
  clampZoom,
  fitViewport,
  interpolateViewport,
  zoomAround,
} from 'frameable-core';

zoomAround({ zoom: 1, pan: { x: 0, y: 0 } }, clampZoom(2), { x: 300, y: 140 });
fitViewport(frames, { width: 1200, height: 800 }, { padding: 48, maxZoom: 2 });
clampViewport(viewport, { width: 1200, height: 800 }, bounds);
interpolateViewport(from, to, 0.5);
```

`zoomAround` changes the zoom and keeps the content under one point in place. `fitViewport` centers one frame or several, and returns `null` when there are none. `clampViewport` keeps the view inside a frame, and `interpolateViewport` returns the steps of an animation. The point and the size are in pixels of the element that holds the viewport.

## Snapping and constraints

```ts
import { runSnappers, snapToGrid, applyBounds } from 'frameable-core';

const { frame, guides } = runSnappers(candidate, [snapToGrid(8)], { kind: 'move', threshold: 4 });
applyBounds(frame, { x: 0, y: 0, width: 1200, height: 800, rotation: 0 });
```

`snapToGrid(size)` rounds the position when moving. When resizing, pass `handle` in the context so it rounds only the dimension being dragged and keeps the opposite edge fixed. Pass `aspectRatio` when the ratio is locked, and snappers keep it.

- `snapToFrames(frames, { edges, centers })` aligns to other frames and returns guides.
- `snapToBounds(bounds, { edges, centers })` aligns to one container.
- `snapToLines(lines)` aligns to `{ axis, position }` lines.
- `snapToRotation(references, { threshold })` turns to the angle of other frames, or to a quarter turn from it.
- `snapToSpacing(frames)` makes the gaps between neighbors equal when moving and resizing. Its guides have `kind: 'gap'`: `axis` is the direction of the gap, `from` and `to` its ends, and `position` where to draw it on the other axis.

`guideToStyle(guide, { thickness, bounds })` turns any guide into an absolute-position style.

## Align and distribute

```ts
import { alignFrames, distributeFrames } from 'frameable-core';

alignFrames(frames, 'left');
alignFrames(frames, 'middle', reference);
distributeFrames(frames, 'x');
distributeFrames(frames, 'y', 24);
```

Both return the new frames in the same order. Without a gap, `distributeFrames` keeps the outermost frames in place.

## Groups and selection

```ts
import {
  groupBounds,
  applyToGroup,
  groupScaleIsExact,
  marqueeFrame,
  selectInMarquee,
  combineSelection,
} from 'frameable-core';

const group = groupBounds(frames);
const next = applyToGroup(frames, group, { ...group, rotation: 30 });
const exact = groupScaleIsExact(frames, group);

const hits = selectInMarquee(items, marqueeFrame(start, end), item => item.frame, 'intersect');
const selected = combineSelection(
  previous,
  hits.map(item => item.id),
  { shift: true }
);
```

## Geometry helpers

`center`, `corners`, `aabb`, `handlePosition`, `localToSurface`, `surfaceToLocal`, `pointerAngle`, `normalizeAngle`, `frameDelta`, `handleCursor`, `mirroredHandle`, `toStyle`, `toFlipTransform`, `toSVGTransform`.

## License

MIT
