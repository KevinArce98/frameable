<div align="center">

<p>
  <a href="https://kevinarce98.github.io/frameable/">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/hero-core-still.svg" />
      <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/hero-core.svg" alt="The frameable-core wordmark inside a selection frame. A cursor resizes it, rotates it and drags it back until it snaps to the center, while the x, y, width, height and rotation below it update." width="100%" />
    </picture>
  </a>
</p>

**The math to move, resize, rotate, snap and align on a 2D canvas.**<br />
Pure functions with no framework, no DOM and no dependencies.

[![npm version](https://img.shields.io/npm/v/frameable-core?label=npm&color=2454ff&labelColor=0b1020)](https://www.npmjs.com/package/frameable-core)
[![CI](https://img.shields.io/github/actions/workflow/status/KevinArce98/frameable/ci.yml?branch=develop&label=CI&labelColor=0b1020)](https://github.com/KevinArce98/frameable/actions/workflows/ci.yml)
[![16.0 kB min+gzip](https://img.shields.io/badge/min%2Bgzip-16.0%20kB-2454ff?labelColor=0b1020)](#you-own-the-geometry-frameable-owns-the-math)
[![types included](https://img.shields.io/npm/types/frameable-core?color=2454ff&labelColor=0b1020)](https://www.npmjs.com/package/frameable-core)
[![MIT license](https://img.shields.io/npm/l/frameable-core?color=2454ff&labelColor=0b1020)](https://github.com/KevinArce98/frameable/blob/main/LICENSE)

[**Live demo**](https://kevinarce98.github.io/frameable/) &nbsp;&nbsp; [**API reference**](#api-reference) &nbsp;&nbsp; [**React**](https://www.npmjs.com/package/frameable) &nbsp;&nbsp; [**Vue**](https://www.npmjs.com/package/frameable-vue)

</div>

## You own the geometry. Frameable owns the math.

A frame is five numbers in your state: `x`, `y`, `width`, `height` and `rotation`. This package is the math that turns a drag, a resize, a turn or a pinch into the next five numbers. The React and Vue packages are built on it.

The banner above is that idea at work. It is not a screen recording: [a script](https://github.com/KevinArce98/frameable/blob/main/scripts/brand/hero.mjs) calls `resize`, `rotationFromPointer` and `snapToBounds` from this package and draws the frames they return.

```bash
npm i frameable-core
```

Runs in workers, Node and [browsers](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#browser-support). The whole package is 16.0 kB min+gzip and tree-shakeable. For ready-made hooks and handles, install [`frameable`](https://www.npmjs.com/package/frameable) for React or [`frameable-vue`](https://www.npmjs.com/package/frameable-vue) for Vue 3.

## Quick start

Every gesture is a function that returns the next frame:

```ts
import { move, resize, rotate, runSnappers, snapToFrames } from 'frameable-core';

const frame = { x: 80, y: 80, width: 240, height: 160, rotation: 0 };
const other = { x: 400, y: 84, width: 120, height: 120, rotation: 0 };

const wider = resize(frame, { handle: 'e', delta: { x: 60, y: 0 }, maxWidth: 280 });
const turned = rotate(frame, { to: 47, step: 15 });
const moved = move(frame, { x: 40, y: 2 });
const snapped = runSnappers(moved, [snapToFrames([other])], { kind: 'move', threshold: 4 });
```

`wider.width` is `280`, `turned.rotation` is `45` and `snapped.frame.y` is `84`, the top of `other`. `snapped.guides` has the line to draw there.

Or call them from your own pointer events, with any framework or none:

```ts
import { fromViewport, move, screenDeltaToSurface, type Frame } from 'frameable-core';

const matrix = fromViewport({ zoom, pan });

export function dragFrame(initial: Frame, down: PointerEvent, event: PointerEvent): Frame {
  const delta = { x: event.clientX - down.clientX, y: event.clientY - down.clientY };
  return move(initial, screenDeltaToSurface(delta, matrix));
}
```

Call `dragFrame` on every `pointermove`, always with the frame and the event of the `pointerdown`. Rounding errors never add up that way.

## The zoom bug, fixed once

Pointer events arrive in screen pixels. Your `x` is in canvas units. Add one to the other on a canvas at 200% and the box runs twice as far as the pointer.

<p>
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/zoom-still.svg" />
    <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/zoom.svg" alt="The same drag on two canvases at 200%. On the left the pointer delta is added to x: the pointer travels 154 px and the box 309 px. On the right, with frameable, both travel 154 px." width="100%" />
  </picture>
</p>

A matrix does that conversion in one place. Make it from your zoom and pan:

```ts
import {
  fromViewport,
  screenDeltaToSurface,
  screenToSurface,
  surfaceToScreen,
} from 'frameable-core';

const matrix = fromViewport({ zoom: 2, pan: { x: 100, y: 40 } });
screenToSurface({ x: 300, y: 140 }, matrix);
screenDeltaToSurface({ x: 10, y: 10 }, matrix);
surfaceToScreen({ x: 100, y: 50 }, matrix);
```

The point is `{ x: 100, y: 50 }` on the canvas and the delta is `{ x: 5, y: 5 }`. `surfaceToScreen` takes the point back to `{ x: 300, y: 140 }`. Matrices compose with `multiply`, so an outer CSS scale and an inner viewport resolve through one call.

## Everything a canvas editor needs

| You want to                                            | Use                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Move, resize and rotate a frame                        | [`move`, `resize`, `rotate`](#operations)                                                                                                  |
| Move, scale and rotate with two fingers                | [`pinch`](#operations)                                                                                                                     |
| Keep a frame inside a container                        | [`applyBounds`](#snapping-and-constraints)                                                                                                 |
| Keep frames from overlapping                           | [`avoidFrames`](#snapping-and-constraints)                                                                                                 |
| Change a frame within its limits                       | [`constrain`](#snapping-and-constraints)                                                                                                   |
| Skew a frame                                           | [`skew`](#skew-and-warp)                                                                                                                   |
| Move the four corners of a frame                       | [`moveCorner`, `toWarpedStyle`](#skew-and-warp)                                                                                            |
| Let a thrown frame slow down and stop                  | [`glideFrom`, `glideOffset`](#inertia)                                                                                                     |
| Reorder lists and move items between them              | [`sortTargets`, `sortPositionAt`, `moveItem`](#sorting)                                                                                    |
| Lay out a column, a row or a grid                      | [`arrangeFrames`](#sorting)                                                                                                                |
| Snap to a grid, other frames, a container, equal gaps  | [`snapToGrid`, `snapToFrames`, `snapToBounds`, `snapToSpacing`](#snapping-and-constraints)                                                 |
| Snap to guide lines, or to the angle or size of others | [`snapToLines`, `snapToRotation`, `snapToSizes`](#snapping-and-constraints)                                                                |
| Align and distribute frames                            | [`alignFrames`, `distributeFrames`](#align-and-distribute)                                                                                 |
| Transform many frames as one                           | [`groupBounds`, `applyToGroup`](#groups-and-selection)                                                                                     |
| Select with a marquee                                  | [`marqueeFrame`, `selectInMarquee`](#groups-and-selection)                                                                                 |
| Find the frames under a point                          | [`hitTest`, `containsPoint`](#groups-and-selection)                                                                                        |
| Convert screen pixels to canvas units                  | [`fromViewport`, `screenToSurface`](#the-zoom-bug-fixed-once)                                                                              |
| Move a frame into a parent or out of it                | [`toChildSpace`, `toParentSpace`](#geometry-helpers)                                                                                       |
| Zoom, pan and fit the canvas                           | [`zoomAround`, `fitViewport`, `revealViewport`](#viewport)                                                                                 |
| Draw a frame with CSS or SVG                           | [`toStyle`, `toSVGTransform`](#geometry-helpers)                                                                                           |
| Get hooks, handles, touch and keyboard                 | [`frameable`](https://www.npmjs.com/package/frameable) for React, [`frameable-vue`](https://www.npmjs.com/package/frameable-vue) for Vue 3 |

<p>
  <a href="https://kevinarce98.github.io/frameable/">
    <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/demo.png" alt="The frameable demo: a rotated image is being dragged on an artboard, and two red guides show what it snapped to. A note below it is warped in perspective, a board with sortable lists is next to the artboard, and a side panel has the options and the frame of the image." width="100%" />
  </a>
</p>

The [live demo](https://kevinarce98.github.io/frameable/) puts all of it on one canvas. It is built with the React package, which calls these functions. Its source is in [`examples/demo`](https://github.com/KevinArce98/frameable/tree/main/examples/demo).

## Made to be built on

**Every function is pure.** It never changes its arguments or touches the DOM, so the same call works in a worker, on a server and in a test.

**Snapping is a function.** It receives the candidate frame and returns a better one, with the guides to draw. Combine the built-in snappers or write your own:

```ts
const snapToBaseline: Snapper = (candidate, ctx) => {
  if (ctx.kind !== 'move') return null;
  const y = Math.round(candidate.y / 4) * 4;
  return { frame: { ...candidate, y }, guides: [{ axis: 'y', position: y }] };
};

runSnappers(candidate, [snapToFrames(others), snapToBaseline], { kind: 'move', threshold: 4 });
```

## API reference

All functions, grouped by task. They take and return plain objects.

### Frame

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

### Operations

```ts
import { move, pinch, resize, rotate, rotationFromPointer } from 'frameable-core';

move(frame, { x: 10, y: 0 }, { axisLock: true });

resize(frame, { handle: 'se', delta: { x: 24, y: 12 }, preserveAspect: true, minWidth: 40 });

rotate(frame, { to: 47, step: 15 });

rotationFromPointer(initialFrame, startPoint, currentPoint);

pinch(frame, [fingerA, fingerB], [movedA, movedB], { minWidth: 40, bounds });
```

`resize` keeps the handle opposite to the one being dragged fixed in surface space, for any rotation. `fromCenter: true` keeps the center fixed instead. `bounds` takes a `Frame` and stops the dragged edge there instead of shifting the frame. `obstacles` takes a list of frames and stops it at them. `flip: true` mirrors the frame when the handle goes past the opposite edge, and `mirroredHandle(handle, before, after)` tells which handle the pointer holds then.

`rotate` also takes `bounds` and `obstacles`: the frame turns around its center, is pushed back inside, and stops at the closest angle that fits. `rotationFromPointer` takes the same options, without `to`, in a last argument. `pinch` applies the move, uniform scale and rotation of two fingers, within the same `Constraints` as the hooks. `rotationThreshold`, in degrees, leaves a small turn out.

### Skew and warp

```ts
import { moveCorner, skew, toWarpedStyle, warpedBounds, warpedCorners } from 'frameable-core';

skew(frame, { handle: 'n', delta: { x: 20, y: 0 }, step: 15, bounds });

const warp = moveCorner(frame, {}, 'ne', { x: -20, y: 10 });
warpedCorners(frame, warp);
warpedBounds(frame, warp);
toWarpedStyle(frame, warp);
```

`skew` slants the frame from one edge and keeps the opposite edge in place. A `Warp` holds how far each corner is from the frame, as a fraction of its size, so it stays valid when the frame changes. `moveCorner` stops before the shape folds, and slides along that limit. `toWarpedStyle` adds a `matrix3d` to the transform of `toStyle`.

### Sorting

```ts
import { arrangeFrames, center, moveItem, sortPositionAt, sortTargets } from 'frameable-core';

const targets = sortTargets(lists, item => item.frame);
const to = sortPositionAt(center(draggedFrame), targets, from);
const next = moveItem(lists, from, to);

arrangeFrames(sizes, { x: 0, y: 0, columns: 3, gap: 8 });
```

A position is `{ list, index }`. `sortTargets` takes a snapshot of the lists, to pass on as it is, and `sortPositionAt` finds the position for a point in it, half way between two places. `nextSortPosition` does the same for an arrow key. `arrangeFrames` lays out sizes in a column, a grid, or a row with `columns: Infinity`.

### Inertia

```ts
import { addSample, glideFrom, glideOffset, velocityAt } from 'frameable-core';

samples = addSample(samples, { x: 300, y: 140, time: performance.now() });
const glide = glideFrom(velocityAt(samples, performance.now()), { timeConstant: 200 });
const offset = glide && glideOffset(glide, elapsedMilliseconds);
```

`glideFrom` returns `null` when the pointer was too slow. Otherwise `glide.offset` is the distance to the resting point and `glide.duration` the time to get there.

### Viewport

```ts
import {
  clampViewport,
  clampZoom,
  fitViewport,
  interpolateViewport,
  revealViewport,
  visibleFrame,
  zoomAround,
} from 'frameable-core';

zoomAround({ zoom: 1, pan: { x: 0, y: 0 } }, clampZoom(2), { x: 300, y: 140 });
fitViewport(frames, { width: 1200, height: 800 }, { padding: 48, maxZoom: 2 });
revealViewport(viewport, { width: 1200, height: 800 }, frames, { padding: { right: 320 } });
visibleFrame(viewport, { width: 1200, height: 800 });
clampViewport(viewport, { width: 1200, height: 800 }, bounds);
interpolateViewport(from, to, 0.5);
```

`zoomAround` changes the zoom and keeps the content under one point in place. `fitViewport` centers one frame or several, and returns `null` when there are none. `revealViewport` pans just enough to show them. The `padding` of both is a number or a value per side. `visibleFrame` returns the part of the canvas on screen. `clampViewport` keeps the view inside a frame, and `interpolateViewport` returns the steps of an animation. The point and the size are in pixels of the element that holds the viewport.

### Snapping and constraints

```ts
import { runSnappers, snapToGrid, applyBounds } from 'frameable-core';

const { frame, guides } = runSnappers(candidate, [snapToGrid(8)], { kind: 'move', threshold: 4 });
applyBounds(frame, { x: 0, y: 0, width: 1200, height: 800, rotation: 0 });
```

`snapToGrid(size, { origin })` puts the top left corner of the box on the lines of a grid when moving. When resizing, pass `handle` in the context, so that it moves only the edges being dragged. The size of a turned frame goes to steps instead. Pass `aspectRatio` when the ratio is locked, and snappers keep it. Put the grid first in the list.

- `snapToFrames(frames, { edges, centers })` aligns to other frames and returns guides. The `frames` of each guide are the ones that it goes through.
- `snapToBounds(bounds, { edges, centers })` aligns to one container.
- `snapToLines(lines)` aligns to `{ axis, position }` lines.
- `snapToRotation(references, { threshold })` turns to the angle of other frames, or to a quarter turn from it.
- `snapToSizes(frames)` takes the width and the height of other frames when resizing. Its guides have `kind: 'size'` and go along both frames.
- `snapToSpacing(frames)` makes the gaps between neighbors equal when moving and resizing. Its guides have `kind: 'gap'`: `axis` is the direction of the gap, `from` and `to` its ends, and `position` where to draw it on the other axis.

`avoidFrames(frame, obstacles, { bounds, axis })` returns the closest place where the frame overlaps none of the obstacles, or `null` when the bounds have no room left. Turned frames count as the box around them.

`constrain(frame, changes, constraints)` applies changes such as the ones of a number field and returns the closest frame that the `Constraints` allow. With a locked ratio, a new width also sets the height.

`guideToStyle(guide, { thickness, bounds })` turns any guide into an absolute-position style.

### Align and distribute

```ts
import { alignFrames, distributeFrames } from 'frameable-core';

alignFrames(frames, 'left');
alignFrames(frames, 'middle', reference);
distributeFrames(frames, 'x');
distributeFrames(frames, 'y', 24);
```

Both return the new frames in the same order. Without a gap, `distributeFrames` keeps the first frame and the one that ends last in place.

### Groups and selection

```ts
import {
  groupBounds,
  applyToGroup,
  groupScaleIsExact,
  groupSizeLimits,
  marqueeFrame,
  selectInMarquee,
  combineSelection,
} from 'frameable-core';

const group = groupBounds(frames);
if (group) {
  const next = applyToGroup(frames, group, { ...group, rotation: 30 });
  const exact = groupScaleIsExact(frames, group);
  const { minWidth, minHeight } = groupSizeLimits(frames, group, { minWidth: 48 });
}

const hits = selectInMarquee(items, marqueeFrame(start, end), item => item.frame, 'intersect');
const selected = combineSelection(
  previous,
  hits.map(item => item.id),
  { shift: true }
);
```

`groupBounds` returns `null` for no frames. `groupSizeLimits` returns how small or large the group can get before one of its frames passes the limits.

`hitTest(items, point, getFrame, { margin })` returns the items under a point, the last one of the list first, because it is the one drawn on top. `containsPoint(frame, point, { margin })` checks a single frame. Both follow the rotation and the skew.

### Geometry helpers

`toChildSpace(frame, parent)` returns the same frame in the coordinates of a parent, which start at its top left corner and turn with it. `toParentSpace(child, parent)` goes back.

`center`, `corners`, `aabb`, `handlePosition`, `localToSurface`, `surfaceToLocal`, `pointerAngle`, `normalizeAngle`, `frameDelta`, `handleCursor`, `mirroredHandle`, `toStyle`, `toFlipTransform`, `toSVGTransform`.

## Where it is going

`1.0` adds `hitTest`, `constrain`, `avoidFrames`, `snapToSizes`, `groupSizeLimits`, `revealViewport`, `visibleFrame` and the functions for nested frames. From `1.0` on the API is stable: a breaking change needs a new major version, and [the reference](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#versions) says what counts as one. The [changelog](https://github.com/KevinArce98/frameable/blob/main/CHANGELOG.md) lists what each release changed. The [migration guide](https://github.com/KevinArce98/frameable/blob/main/docs/migration.md) says what to change in code written for `0.4`.

`HANDLES` and `SKEW_HANDLES` list the names of the handles. `frameable-core/internal` is for the packages of this repository and can change in any release.

The design started from the open issues of `react-moveable`, `react-rnd` and `@use-gesture/react`. Most of them are about five things: sizes and angles that drift, a parent that is zoomed or turned, groups, snapping, and inputs inside the element. They share one cause: the library reads the geometry from the DOM and writes styles back. Here the geometry stays in your state.

## Contributing

Issues and pull requests are welcome. The [contributing guide](https://github.com/KevinArce98/frameable/blob/main/CONTRIBUTING.md) explains how to set up the project, test it and send a change. To report a vulnerability, read the [security policy](https://github.com/KevinArce98/frameable/blob/main/SECURITY.md).

## License

[MIT](https://github.com/KevinArce98/frameable/blob/main/LICENSE) © [Kevin Arias](https://github.com/KevinArce98)
