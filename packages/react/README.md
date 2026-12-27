<div align="center">

<p>
  <a href="https://kevinarce98.github.io/frameable/">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/hero-still.svg" />
      <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/hero.svg" alt="The frameable wordmark inside a selection frame. A cursor resizes it, rotates it and drags it back until it snaps to the center, while the x, y, width, height and rotation below it update." width="100%" />
    </picture>
  </a>
</p>

**Drag, resize, rotate, snap and select on a 2D canvas.**<br />
Headless React hooks that stay correct under any zoom.

[![npm version](https://img.shields.io/npm/v/frameable?label=npm&color=2454ff&labelColor=0b1020)](https://www.npmjs.com/package/frameable)
[![CI](https://img.shields.io/github/actions/workflow/status/KevinArce98/frameable/ci.yml?branch=develop&label=CI&labelColor=0b1020)](https://github.com/KevinArce98/frameable/actions/workflows/ci.yml)
[![42.0 kB min+gzip](https://img.shields.io/badge/min%2Bgzip-42.0%20kB-2454ff?labelColor=0b1020)](#how-it-compares)
[![types included](https://img.shields.io/npm/types/frameable?color=2454ff&labelColor=0b1020)](https://www.npmjs.com/package/frameable)
[![MIT license](https://img.shields.io/npm/l/frameable?color=2454ff&labelColor=0b1020)](https://github.com/KevinArce98/frameable/blob/main/LICENSE)

[**Live demo**](https://kevinarce98.github.io/frameable/) &nbsp;&nbsp; [**API reference**](https://github.com/KevinArce98/frameable/blob/main/docs/api.md) &nbsp;&nbsp; [**Vue**](https://www.npmjs.com/package/frameable-vue) &nbsp;&nbsp; [**Core math**](https://www.npmjs.com/package/frameable-core)

</div>

## You own the geometry. Frameable owns the math.

A frame is five numbers in your state: `x`, `y`, `width`, `height` and `rotation`. Frameable turns pointer, touch and keyboard input into the next five numbers and hands them to you. Keep them in `useState`, Zustand, Yjs or a database row.

The banner above is that idea at work. It is not a screen recording: [a script](https://github.com/KevinArce98/frameable/blob/main/scripts/brand/hero.mjs) calls `resize`, `rotationFromPointer` and `snapToBounds` from `frameable-core` and draws the frames they return.

```bash
npm i frameable
```

Needs React 18 or newer, and [Chrome 92, Firefox 90 or Safari 15.4](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#browser-support). For Vue 3, install [`frameable-vue`](https://www.npmjs.com/package/frameable-vue).

## Quick start

Handles, outline and rotation in one component:

```tsx
import { useState } from 'react';
import { Surface, Transformer } from 'frameable';
import 'frameable/transformer.css';

export function Canvas() {
  const [frame, setFrame] = useState({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });

  return (
    <Surface style={{ position: 'absolute', inset: 0 }}>
      <Transformer frame={frame} onChange={setFrame}>
        Drag me
      </Transformer>
    </Surface>
  );
}
```

Or keep your own markup and spread the props where you want them:

```tsx
import { toStyle, useFrame, type Frame } from 'frameable';

type BoxProps = { frame: Frame; onChange: (frame: Frame) => void };

export function Box({ frame, onChange }: BoxProps) {
  const box = useFrame({ frame, onChange, constraints: { minWidth: 40, minHeight: 40 } });
  const drag = box.getDragProps();

  return (
    <div
      {...box.getKeyboardProps()}
      {...drag}
      className="box"
      style={{ ...toStyle(frame), ...drag.style }}
    >
      <span {...box.getHandleProps('se')} className="resize-handle" />
      <span {...box.getRotateProps()} className="rotate-handle" />
    </div>
  );
}
```

Render `Box` inside a `Surface`. The class names are yours: `useFrame` ships no CSS.

## The zoom bug, fixed once

Pointer events arrive in screen pixels. Your `x` is in canvas units. Add one to the other on a canvas at 200% and the box runs twice as far as the pointer.

<p>
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/zoom-still.svg" />
    <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/zoom.svg" alt="The same drag on two canvases at 200%. On the left the pointer delta is added to x: the pointer travels 154 px and the box 309 px. On the right, with frameable, both travel 154 px." width="100%" />
  </picture>
</p>

`Surface` does that conversion in one place. Pass it your viewport, or pass nothing and it measures itself, including CSS `zoom`, `scale()` and `rotate()` on any ancestor.

```tsx
<Surface viewport={{ zoom, pan }}>{children}</Surface>
```

[`useViewport`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#useviewportoptions) adds the wheel, trackpad and touch pinch, panning with space or one finger, zoom to fit, and panning when a drag reaches the edge. In a native scroll container, a drag that reaches the edge scrolls it.

## Everything a canvas editor needs

| You want to                                            | Use                                                                                                                                       |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Move, resize and rotate an element                     | [`useFrame`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#useframeoptions)                                              |
| Get handles that are already drawn                     | [`Transformer`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#usegroupoptions-and-transformer)                           |
| Select with a marquee, `Shift` + click or the keyboard | [`useSelection`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#useselectionoptions)                                      |
| Transform many elements as one                         | [`useGroup`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#usegroupoptions-and-transformer)                              |
| Draw a new element by dragging                         | [`useDraw`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#usedrawoptions)                                                |
| Drag a copy with `Alt`                                 | [`onDuplicate`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#duplicating)                                               |
| Keep elements from overlapping                         | [`obstacles`, `avoidFrames`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#constraints)                                  |
| Put an element inside another one                      | [Nested `Surface`, `toChildSpace`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#nested-frames)                          |
| Skew an element                                        | [`getSkewProps`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#skew)                                                     |
| Move the four corners of an element                    | [`useWarp`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#usewarpoptions)                                                |
| Let a thrown element or canvas slow down and stop      | [`inertia`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#inertia)                                                       |
| Reorder lists and move items between them              | [`useSortable`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#usesortableoptions)                                        |
| Snap to a grid, other frames, a container, equal gaps  | [`snapToGrid`, `snapToFrames`, `snapToBounds`, `snapToSpacing`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#snapping)  |
| Snap to guide lines, or to the angle or size of others | [`snapToLines`, `snapToRotation`, `snapToSizes`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#snapping)                 |
| Draw the alignment guides                              | [`Guides`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#guides)                                                         |
| Align and distribute a selection                       | [`group.arrange`, `alignFrames`, `distributeFrames`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#align-and-distribute) |
| Zoom, pan and fit the canvas                           | [`useViewport`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#useviewportoptions)                                        |
| Scroll a page over elements that a finger can move     | [`pressDelay`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#touch)                                                      |
| Scale and rotate with two fingers                      | [`usePinch`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#usepinchoptions)                                              |
| Undo and redo                                          | [`useHistory`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#usehistoryoptions)                                          |
| Find the elements under a point                        | [`hitTest`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#hit-testing)                                                   |
| Read changes to a screen reader                        | [`useAnnouncer`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#useannounceroptions)                                      |
| Compute layouts on a server or in another framework    | [`frameable-core`](https://www.npmjs.com/package/frameable-core), pure functions with no DOM and no dependencies                          |

<p>
  <a href="https://kevinarce98.github.io/frameable/">
    <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/demo.png" alt="The frameable demo: a rotated image is being dragged on an artboard, and two red guides show what it snapped to. A note below it is warped in perspective, a board with sortable lists is next to the artboard, and a side panel has the options and the frame of the image." width="100%" />
  </a>
</p>

The [live demo](https://kevinarce98.github.io/frameable/) puts all of it on one canvas. Its source is in [`examples/demo`](https://github.com/KevinArce98/frameable/tree/main/examples/demo). [`examples/react`](https://github.com/KevinArce98/frameable/tree/main/examples/react) has the smallest working example of each hook, one file per hook, and [`examples/vue`](https://github.com/KevinArce98/frameable/tree/main/examples/vue) the same for Vue.

## Made to be built on

**Snapping is a function.** It receives the candidate frame and returns a better one, with the guides to draw. Combine the built-in snappers or write your own:

```ts
const snapToBaseline: Snapper = (candidate, ctx) => {
  if (ctx.kind !== 'move') return null;
  const y = Math.round(candidate.y / 4) * 4;
  return { frame: { ...candidate, y }, guides: [{ axis: 'y', position: y }] };
};

useFrame({ frame, onChange, snap: [snapToFrames(others), snapToBaseline] });
```

**Undo has one place to live.** Every interaction is a transaction that knows the frame before and after it, and so is every change you make with `transform` or `arrange`. [`useHistory`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#usehistoryoptions) turns them into steps:

```ts
const history = useHistory({ value: frame, onChange: setFrame });
useFrame({ frame, onChange: setFrame, onTransaction: history.onTransaction });

history.undo();
```

**The keyboard works.** Arrows move, `Alt` + arrows resize, `Cmd` or `Ctrl` + `[` `]` rotate, `Escape` restores the frame, `Space` selects. `Shift` and `Alt` do what they do in Figma, and holding `Cmd` or `Ctrl` turns snapping off. [All keys and modifiers](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#keyboard).

**Inputs stay inputs.** Pressing a text field, a button or a link inside a frame does not start a drag.

## How it compares

|                             | frameable                       | react-moveable           | react-rnd                      | @use-gesture/react    |
| --------------------------- | ------------------------------- | ------------------------ | ------------------------------ | --------------------- |
| What you get                | Hooks and a `Transformer`       | A component              | A component                    | Gesture deltas        |
| Resize handles              | Yes                             | Yes                      | Yes                            | You build them        |
| Rotate                      | Yes                             | Yes                      | No                             | You build it          |
| Groups                      | Yes                             | Yes                      | No                             | No                    |
| Marquee selection           | Yes                             | With `react-selecto`     | No                             | No                    |
| Snapping                    | Functions you can combine       | Built in, set with props | Grid                           | No                    |
| Keyboard                    | Move, resize, rotate and select | No                       | No                             | Arrow keys drag       |
| Drag under a scaled parent  | Follows the pointer             | Follows the pointer      | Follows it if you pass `scale` | You convert the delta |
| Drag under a rotated parent | Follows the pointer             | Follows the pointer      | Drifts                         | You convert the delta |
| Size, min+gzip              | 42.0 kB                         | 77.1 kB                  | 14.2 kB                        | 9.1 kB                |
| Last release                | Dec 2026                        | Dec 2023                 | Dec 2026                       | Mar 2024              |

Checked in December 2026 with react-moveable 0.56.0, react-rnd 10.5.6 and @use-gesture/react 10.3.1. Sizes are the whole package bundled with esbuild, without React. The frameable size includes `frameable-core`, and importing only `useFrame` and `Surface` takes 16.3 kB. The two drag rows come from the same 100 px drag in Chrome under `scale(2)`, `zoom: 2` and `rotate(30deg)`.

Pick something else when it fits better:

- **Drop zones, dropped files and lists that the page lays out:** `@dnd-kit/react` or `pragmatic-drag-and-drop`. `useSortable` reorders items whose frames you know. It has no generic drop targets and does not measure your elements.
- **Clipping and rounded corner handles:** `react-moveable` has them. Frameable does not.
- **One resizable window that never rotates:** `react-rnd` is smaller and does the job.

## Where it is going

`1.0` adds undo and redo, hit testing, obstacles, nested frames, press and hold on touch screens, panning with one finger, a canvas that glides, snapping to equal sizes and snapping while you pinch. From `1.0` on the API is stable: a breaking change needs a new major version, and [the reference](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#versions) says what counts as one. The [changelog](https://github.com/KevinArce98/frameable/blob/main/CHANGELOG.md) lists what each release changed. The [migration guide](https://github.com/KevinArce98/frameable/blob/main/docs/migration.md) says what to change in code written for `0.4`.

The design started from the open issues of the libraries above. Most of them are about five things: sizes and angles that drift, a parent that is zoomed or turned, groups, snapping, and inputs inside the element. They share one cause: the library reads the geometry from the DOM and writes styles back. Here the geometry stays in your state.

## Contributing

Issues and pull requests are welcome. The [contributing guide](https://github.com/KevinArce98/frameable/blob/main/CONTRIBUTING.md) explains how to set up the project, test it and send a change. To report a vulnerability, read the [security policy](https://github.com/KevinArce98/frameable/blob/main/SECURITY.md).

## License

[MIT](https://github.com/KevinArce98/frameable/blob/main/LICENSE) © [Kevin Arias](https://github.com/KevinArce98)
