<p align="center">
  <strong>frameable</strong><br />
  Headless drag, resize, rotate and selection for React. Correct under any zoom.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/frameable"><img alt="npm" src="https://img.shields.io/npm/v/frameable?color=3b82f6&label=npm" /></a>
  <a href="https://bundlephobia.com/package/frameable"><img alt="size" src="https://img.shields.io/bundlephobia/minzip/frameable?color=3b82f6&label=min%2Bgzip" /></a>
  <img alt="license" src="https://img.shields.io/badge/license-MIT-3b82f6" />
</p>

<p align="center">
  <a href="https://kevinarce98.github.io/frameable/"><strong>Live demo</strong></a> · <a href="https://github.com/KevinArce98/frameable/blob/main/RFC-001-api.md">RFC 001</a>
</p>

---

**You own the geometry. Frameable owns the math.**

Frameable turns pointer and keyboard input into changes to a plain `Frame` object that lives in your state. It never reads layout from the DOM and never writes styles, so it stays correct inside zoomed canvases, CSS `transform`, CSS `zoom`, nested rotated groups and virtualized lists.

It is the successor to the role `react-moveable`, `react-rnd` and `@use-gesture/react` play today, designed around the failure modes those libraries collected in their issue trackers.

```bash
npm i frameable
```

Using Vue? [`frameable-vue`](https://github.com/KevinArce98/frameable/tree/main/packages/vue) has the same features as composables.

## Quick start

```tsx
import { useState } from 'react';
import { Surface, useFrame, toStyle } from 'frameable';

function Box({ frame, onChange }) {
  const f = useFrame({ frame, onChange, constraints: { minWidth: 40, minHeight: 40 } });

  return (
    <div
      {...f.getDragProps()}
      {...f.getKeyboardProps()}
      style={{ ...toStyle(frame), ...f.getDragProps().style }}
    >
      <span {...f.getHandleProps('se')} className="handle" />
      <span {...f.getRotateProps()} className="rotate" />
    </div>
  );
}

export function Canvas() {
  const [frame, setFrame] = useState({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });

  return (
    <Surface style={{ position: 'absolute', inset: 0 }}>
      <Box frame={frame} onChange={setFrame} />
    </Surface>
  );
}
```

The frame is yours. Put it in `useState`, Zustand, Jotai, Yjs or a database row. Frameable only calls `onChange` with the next value.

## Why another one

Open issues on the libraries this replaces cluster into five problems. Each one is a consequence of the library reading and writing the DOM.

| Problem                                                  | Frameable                                                                                    |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Resize and rotate math drifts, subpixel rounding         | Deltas are computed from the initial pointer, never accumulated                              |
| Breaks when a parent is zoomed or transformed            | `Surface` converts screen pixels to surface units with an explicit matrix                    |
| Inputs and editable text inside the element stop working | Pointer downs on `input`, `textarea`, `button`, `a` and editable text are ignored by default |
| Snapping is a wall of boolean flags                      | A snapper is a function: `(candidate, ctx) => { frame, guides }`                             |
| No keyboard, no screen reader                            | `getKeyboardProps()` ships arrow keys and ARIA attributes, `useAnnouncer` reads the result   |

## Zoomed canvases

Pass your zoom and pan to `Surface` and every interaction resolves in surface units. Or omit `viewport` and let `Surface` measure its own element, which also handles CSS `zoom`, `transform: scale()` and `transform: rotate()` on ancestors.

```tsx
<Surface viewport={{ zoom, pan }} style={{ position: 'absolute', inset: 0 }}>
  <div
    style={{
      transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
      transformOrigin: '0 0',
    }}
  >
    <Box frame={frame} onChange={setFrame} />
  </div>
</Surface>
```

[`useViewport`](#useviewportoptions) adds the wheel, space and drag, zoom to fit and panning at the edges.

## API

### `useFrame(options)`

| Option                | Type                   | Description                                                                                                        |
| --------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `frame`               | `Frame`                | Controlled value: `{ x, y, width, height, rotation }` in surface units                                             |
| `onChange`            | `(frame) => void`      | Called on every animation frame during an interaction and once at the end                                          |
| `onTransaction`       | `(t) => void`          | Full lifecycle: `start`, `update`, `end`, `cancel` with `initial`, `frame`, `delta`, `modifiers`, `source`         |
| `constraints`         | `Constraints`          | `minWidth`, `minHeight`, `maxWidth`, `maxHeight`, `aspectRatio`, `bounds`, `operations`, `rotationStep`, see below |
| `snap`                | `Snapper \| Snapper[]` | Composable snapping, see below                                                                                     |
| `snapThreshold`       | `number`               | Snap distance in screen pixels. Default `4`                                                                        |
| `dragThreshold`       | `number`               | Screen pixels the pointer must travel before the frame changes. Default `3`. `0` reacts to the first pixel         |
| `disabled`            | `boolean`              | Handlers stay attached but do nothing. Turning it on mid-interaction cancels the live transaction                  |
| `interactiveSelector` | `string \| false`      | Elements inside the frame, not its ancestors, that should receive pointer events instead of starting a drag        |
| `modifiers`           | `boolean`              | Set to `false` to turn off the Shift and Alt behaviors below, also for the keyboard                                |
| `label`               | `string`               | Accessible name for the frame                                                                                      |
| `surface`             | `RefObject`            | The `Surface` ref. Only needed when the hook is called in the component that renders `Surface`, or above it        |

Returns `{ frame, isActive, transaction, guides, operations, cancel, getDragProps, getHandleProps, getRotateProps, getKeyboardProps }`. Spread the prop getters on your elements. `operations` lists the allowed operations, so you can skip the handles you do not need. Handles are named `n`, `ne`, `e`, `se`, `s`, `sw`, `w`, `nw`.

A click never changes the frame, even with snapping on and a slightly shaky pointer. Once the pointer passes `dragThreshold`, the frame follows it from the point where it was pressed. Unmounting mid-interaction emits `cancel`. The default `interactiveSelector` does not treat `contenteditable="false"` as editable.

### Constraints

- `bounds` is a `Frame`. A move is pushed back inside. A resize stops the dragged edge at the bounds and keeps the opposite edge fixed. A rotation turns around the center and is then pushed back inside. If the turned frame cannot fit, it stops at the closest angle that does. A frame that already does not fit at its current angle rotates freely.
- `rotationStep` applies to pointer and keyboard rotation. Each key press goes to the next multiple. `Shift` uses 15° instead.
- `operations` limits the frame to some of `move`, `resize` and `rotate`. All are allowed by default.

### Modifiers

Same semantics as Figma, on by default. Pressing or releasing a modifier mid-drag applies immediately, without moving the pointer.

- `Shift` while resizing keeps the aspect ratio. While rotating, snaps to 15°. While moving, locks to one axis.
- `Alt` while resizing scales from the center.
- `Escape` cancels the interaction and restores the initial frame.

### Keyboard

| Keys                   | Action                                                                      |
| ---------------------- | --------------------------------------------------------------------------- |
| Arrows                 | Move by 1                                                                   |
| `Shift` + Arrows       | Move by 10                                                                  |
| `Alt` + Arrows         | Resize from the bottom-right                                                |
| `Cmd`/`Ctrl` + `[` `]` | Rotate by 1° or to the next multiple of `rotationStep`, by 15° with `Shift` |
| `Enter`                | Start a keyboard transaction, `Enter` again confirms it                     |
| `Escape`               | Cancel the keyboard transaction and restore the initial frame               |

Without `Enter`, every key press is its own transaction. After `Enter`, all keys belong to one transaction until it is confirmed, cancelled or the element loses focus, so undo sees a single step. `getKeyboardProps()` returns `onKeyDown` and `onBlur`: if you add your own, call these too.

### Snapping

```tsx
import { snapToBounds, snapToFrames, snapToSpacing } from 'frameable';

useFrame({
  frame,
  onChange,
  snap: [snapToFrames(otherFrames), snapToSpacing(otherFrames), snapToBounds(artboard)],
});
```

| Snapper                                    | Snaps                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `snapToGrid(size)`                         | The position when moving. When resizing, the dragged dimension, with the opposite edge fixed            |
| `snapToFrames(frames, { edges, centers })` | Edges and centers to other frames, when moving and resizing, also rotated or with a locked aspect ratio |
| `snapToBounds(bounds, { edges, centers })` | The same against one container. Its guides span the whole container                                     |
| `snapToSpacing(frames)`                    | Equal gaps between neighbors when moving, with one guide per gap                                        |

`snapThreshold` is in screen pixels, converted to surface units through the current zoom. Keyboard nudges are never snapped. Snappers run in order and each one receives the result of the previous one, so the last to move an axis wins and guides that no longer apply are dropped. A snap that would break `minWidth`, `maxHeight` or a locked aspect ratio, or push the frame further out of `bounds`, is discarded. When moving, that is decided per axis. A custom snapper is a pure function. Return `null` to pass through.

```ts
const snapToBaseline: Snapper = (candidate, ctx) => {
  if (ctx.kind !== 'move') return null;
  const y = Math.round(candidate.y / 4) * 4;
  return { frame: { ...candidate, y }, guides: [{ axis: 'y', position: y }] };
};
```

`ctx.aspectRatio` is set while the ratio is locked, by a constraint or by `Shift`. A resize snapper should keep it, or its result is discarded.

### `Guides`

Draws the guides that hooks and snappers return. Render it inside the same transformed element as your frames.

```tsx
import 'frameable/transformer.css';

<Guides guides={f.guides} zoom={zoom} />;
```

Pass `zoom` to keep lines one screen pixel wide, and `bounds` to limit guides without an extent. Set the color with `--frameable-guide-color`. Equal-spacing guides get the class `frameable-guide--gap` and their distance in `data-frameable-gap`, so a label is one CSS rule: `.frameable-guide--gap::after { content: attr(data-frameable-gap); }`. To draw them yourself, use `guideToStyle(guide, { thickness, bounds })`.

### `useSelection(options)`

Marquee and click selection over any set of frames. It reads frames through `getFrame`, never the DOM, so virtualized and off-screen items are selectable.

```tsx
const surface = useRef<SurfaceHandle>(null);

const sel = useSelection({
  items,
  selected,
  onChange: setSelected,
  getFrame: item => item.frame,
  mode: 'intersect',
  surface,
});

<Surface ref={surface} {...sel.getSurfaceProps()}>
  {items.map(item => (
    <Box key={item.id} {...sel.getItemProps(item.id)} />
  ))}
  {sel.marquee && <div style={toStyle(sel.marquee)} />}
</Surface>;
```

| Option                | Description                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| `mode`                | `'intersect'` (default) or `'contain'`                                                                  |
| `getId`               | Required unless items have a string `id`                                                                |
| `surface`, `viewport` | Resolve the marquee through the `Surface` zoom and pan. Pass the `Surface` ref, or `viewport` alone     |
| `onTransaction`       | `select` lifecycle (`start`, `update`, `end`, `cancel`) so history can coalesce a marquee into one step |
| `interactiveSelector` | Presses on matching elements never start a marquee. Same default as `useFrame`                          |

`Shift` + click toggles, `Shift` + drag adds, `Alt` + drag subtracts, `Escape` restores the previous selection. Pressing a member of a multi-selection keeps the selection so you can drag the group. Releasing without dragging selects only that member, also when a draggable `Transformer` covers it. `cancel()` drops a live marquee. `getSurfaceProps(userProps)` and `getItemProps(id, userProps)` compose with your own handlers and `style`.

### `useGroup(options)` and `Transformer`

`useGroup` turns N items into one transformable frame and applies every change back to them. It calls `useFrame` internally, so it returns the same prop getters (`getDragProps`, `getHandleProps`, `getRotateProps`, `getKeyboardProps`) plus `frame`, `guides`, `operations` and `isActive`. `Transformer` is the one styled component, built on the same controller.

```tsx
import 'frameable/transformer.css';

const group = useGroup({
  items: selectedItems,
  getFrame: item => item.frame,
  onChange: updates => updateMany(updates),
  snap: snapToFrames(otherFrames),
});

<Transformer {...group.getTransformerProps()} draggable={false} zoom={zoom} />;
```

- `onChange` receives `{ id, frame }[]`. `onTransaction` receives the group transaction plus `members`, one `{ id, initial, frame }` per item, so undo and sync get per-member before and after values.
- `group.frame` is `null` for an empty selection. It keeps its rotation after a transaction for as long as the items stay where the group left them, so repeated rotation pivots around the same point. If the items change from outside, it falls back to an unrotated bounding box.
- To drag the group from the members themselves, spread `group.getDragProps()` on each selected member and render `<Transformer draggable={false} />`. Members stay clickable and `Shift` + click keeps working.
- `constraints` apply to the group box, not to each member.
- A `Frame` cannot represent shear, so a non-uniform scale is only exact for members aligned to the group axes in quarter turns. `nonUniformScale` decides what happens otherwise. `'lock'` (default) keeps the aspect ratio of the group while any member is turned off the group axes, so every resize stays exact. `'approximate'` allows free resizing and fits each turned member to its stretched axis, keeping its area. When all members share one rotation, the group adopts it and resizes freely and exactly.
- `Transformer` also works alone with `frame` and `onChange`, accepts every `useFrame` option plus `handles`, `rotate`, `draggable`, `zoom`, `className` and `onGuidesChange`. Pass the viewport `zoom` so handles and outline keep their on-screen size. It hides the handles for operations that `constraints.operations` excludes. Style it with `--frameable-color` and `--frameable-handle-size`, which can be set on any ancestor. Handle cursors follow the rotation of the frame. If you draw your own handles, `handleCursor(handle, rotation)` returns the cursor.
- When `useGroup` is called in the component that renders `Surface`, pass it the `surface` ref, or it will ignore the zoom and pan.

### Align and distribute

```ts
import { alignFrames, distributeFrames } from 'frameable';

alignFrames(frames, 'left');
alignFrames(frames, 'middle', artboard);
distributeFrames(frames, 'x');
distributeFrames(frames, 'y', 24);
```

Both return the new frames in the same order. Alignments are `left`, `center`, `right`, `top`, `middle` and `bottom`, against the box around all frames or a reference frame. `distributeFrames` keeps the outermost frames in place and equalizes the gaps between them, or uses the gap you pass. Rotated frames are measured by their bounding box.

### `usePinch(options)`

Two fingers move, scale and rotate one frame. Put the handlers on `Surface`, so fingers do not have to fit inside a small frame.

```tsx
const surface = useRef<SurfaceHandle>(null);
const pinch = usePinch({ frame, onChange, constraints, surface, controller: [f, sel] });

<Surface ref={surface} {...pinch.getPinchProps()} />;
```

- `controller` takes the results of the `useFrame` or `useGroup` that drive the same frame, and of `useSelection`. When the second finger lands, their live interaction is cancelled and the pinch continues from the current frame, without a jump. Always pass them: without `controller`, the interaction of the first finger stays open.
- Transactions have the kind `pinch`. `initial` is the frame before the first finger moved it, so undo restores everything in one step.
- To pinch a group, spread its options: `usePinch({ ...group.getPinchOptions(), surface, controller: [group, sel] })`. Every member follows, and transactions carry `members` as in any other group interaction.
- `constraints` work as in `useFrame`. Scaling is always uniform. `operations` turns off moving, scaling or rotating.
- The handlers are capture-phase pointer props. `useSelection` also uses `onPointerDownCapture`, so compose them: `sel.getSurfaceProps(pinch.getPinchProps())`.

### `useAnnouncer(options)`

Screen reader announcements for the whole canvas. Render its live region once and pass it every transaction.

```tsx
const announcer = useAnnouncer();

useFrame({ frame, onChange, onTransaction: announcer.onTransaction });

<div {...announcer.getLiveRegionProps()} />;
```

By default it announces the keyboard mode, the position, size or angle after every key, and the result of pointer interactions, in English. Pass `format(transaction)` to translate or change the text, and return `null` to stay silent. `announce(message)` reads anything else. Pass the `usePinch` transactions to the same announcer, so that a pinch taking over a drag is not read as a cancellation.

### `useViewport(options)`

Zoom and pan for the canvas. Like a frame, the viewport is a plain object that lives in your state.

```tsx
const surface = useRef<SurfaceHandle>(null);
const [viewport, setViewport] = useState({ zoom: 1, pan: { x: 0, y: 0 } });
const view = useViewport({ viewport, onChange: setViewport, surface });

<Surface ref={surface} viewport={viewport} />;
<button onClick={() => view.fit(frame, { padding: 48 })}>Zoom to fit</button>;
```

It listens on the `Surface` element, so there are no props to spread:

| Input                                          | Result                                                        |
| ---------------------------------------------- | ------------------------------------------------------------- |
| Wheel, or two fingers on a trackpad            | Pan. `Shift` turns a vertical wheel sideways                  |
| `Ctrl` or `Cmd` + wheel, or a trackpad pinch   | Zoom around the pointer                                       |
| `Space` + drag, or drag with the middle button | Pan, also when it starts on a frame, without moving the frame |
| Dragging, resizing or a marquee near an edge   | The canvas pans that way, faster closer to the edge           |

| Option                 | Description                                                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `viewport`, `onChange` | Controlled value, always reported with `zoom` and `pan`                                                                                                            |
| `surface`              | The `Surface` ref. Needed when the hook is called in the component that renders `Surface`                                                                          |
| `minZoom`, `maxZoom`   | `0.1` and `8` by default                                                                                                                                           |
| `autoPan`              | `true` by default. `false` turns off panning at the edges. `{ margin, speed }` sets the zone in screen pixels, `40`, and the top speed in pixels per second, `800` |
| `disabled`             | Turns off every input. `zoomTo` and `fit` keep working                                                                                                             |

- `zoomTo(zoom, point?)` keeps a client point in place, or the center of the surface. `fit(frames, { padding, minZoom, maxZoom })` centers one frame or several.
- `panState` is `'idle'`, `'ready'` while `Space` is held, or `'panning'`. Use it for the cursor.
- `Space` keeps its meaning in text fields and on focused buttons. The wheel does not pan over an element with `data-frameable-ignore`, so its content can scroll.
- Panning at the edges finds the canvas through the surface. Pass the same `surface` ref to `useSelection` and `useGroup` when they are called above `Surface`.
- Two fingers on a touch screen belong to `usePinch`. They do not move the viewport.

### `Surface`

Provides the coordinate system. Renders a `div`, accepts `viewport={{ zoom, pan }}` and any div props. Exposes `getMatrix()` through its ref so you can convert pointer positions yourself.

`Surface` accounts for its own border and scroll position, and for rotated ancestors. It is measured when an interaction starts and again when something scrolls, the window is resized or `viewport` changes, so a frame stays under the pointer while you scroll or zoom mid-drag. If you transform an ancestor by other means during a drag, call `invalidate()` on the ref.

### `frameable-core`

```bash
npm i frameable-core
```

Everything above is built on pure functions with no React and no DOM: `move`, `resize`, `rotate`, `pinch`, `applyBounds`, `runSnappers`, `alignFrames`, `groupBounds`, `applyToGroup`, `selectInMarquee`, `combineSelection`, `zoomAround`, `fitViewport`, viewport matrices and style helpers. Use it to build bindings for other frameworks or to precompute layouts on the server.

## Comparison

|                             | Frameable             | react-moveable | react-rnd    | @use-gesture/react |
| --------------------------- | --------------------- | -------------- | ------------ | ------------------ |
| Last release                | active                | Dec 2023       | Mar 2026     | Mar 2024           |
| Controlled geometry         | yes                   | no             | partial      | n/a                |
| Correct under zoomed parent | yes                   | no             | no           | manual             |
| Rotate                      | yes                   | yes            | no           | manual             |
| Snapping                    | function              | flags          | grid only    | no                 |
| Keyboard                    | yes                   | no             | no           | no                 |
| Pinch                       | yes                   | yes            | no           | yes                |
| Headless                    | yes                   | no             | no           | yes                |
| Size, min+gzip              | 11.4 kB + 6.8 kB core | 106 kB         | not measured | 8 kB               |

That is everything. With tree shaking, `useFrame` and `Surface` take 6.6 kB, core included.

Frameable is complementary to `@dnd-kit/react` and `pragmatic-drag-and-drop`. Use those when the question is "where in this list does this go". Use Frameable when the question is "what are the coordinates of this thing now".

## Roadmap

- **0.1** (released) `useFrame`, `Surface`, `snapToGrid`, keyboard. Replaces `react-rnd`.
- **0.2** (released) `useSelection`, `useGroup`, `snapToFrames`, styled `Transformer`. Replaces `react-moveable` and `react-selecto`.
- **0.3** (released) `usePinch`, `useAnnouncer`, `Guides`, `snapToBounds`, `snapToSpacing`, align and distribute, keyboard transactions, Vue bindings.
- **0.4** `useViewport`: wheel, zoom around the pointer, pan, zoom to fit, and panning at the edges during a drag.
- **1.0** API freeze.

The original design, with the data behind these decisions, is in [RFC 001](https://github.com/KevinArce98/frameable/blob/main/RFC-001-api.md). Its implementation status section lists where the shipped API differs.

## License

MIT

## Development

```bash
pnpm install
pnpm test:run
pnpm lint
pnpm typecheck
pnpm build
pnpm dev
pnpm test:e2e
```

`pnpm dev` starts the demo in `examples/demo`: a dark canvas with zoom, pan and zoom to fit, an optional CSS `zoom` on the parent, snapping to layers, equal spacing and an artboard, marquee selection, a group transformer, align and distribute, pinch gestures, screen reader announcements, a live frame inspector and the transaction log.

`pnpm test:e2e` drives that demo in Chromium, Firefox and WebKit with Playwright. Install the browsers once with `pnpm --filter demo exec playwright install`. Pass `--project=chromium` to use only one.
