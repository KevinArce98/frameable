# Frameable API

Everything exported by `frameable` for React. [`frameable-vue`](../packages/vue/README.md) has the same features as composables, with the differences listed in its README. [`frameable-core`](../packages/core/README.md) is the math on its own.

- One element: [`useFrame`](#useframeoptions), [constraints](#constraints), [modifiers](#modifiers), [keyboard](#keyboard), [inertia](#inertia), [skew](#skew), [`useWarp`](#usewarpoptions)
- Snapping: [snappers](#snapping), [`Guides`](#guides)
- Several elements: [`useSelection`](#useselectionoptions), [`useGroup` and `Transformer`](#usegroupoptions-and-transformer), [align and distribute](#align-and-distribute), [`useSortable`](#usesortableoptions)
- The canvas: [`Surface`](#surface), [zoomed canvases](#zoomed-canvases), [`useViewport`](#useviewportoptions), [`usePinch`](#usepinchoptions), [`useAnnouncer`](#useannounceroptions)

## `useFrame(options)`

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
| `inertia`             | `boolean \| object`    | Lets a thrown frame keep going and slow down. Off by default, see [inertia](#inertia)                              |
| `label`               | `string`               | Accessible name for the frame                                                                                      |
| `surface`             | `RefObject`            | The `Surface` ref. Only needed when the hook is called in the component that renders `Surface`, or above it        |

Returns `{ frame, isActive, transaction, guides, operations, cancel, getDragProps, getHandleProps, getRotateProps, getSkewProps, getKeyboardProps }`. Spread the prop getters on your elements. `operations` lists the allowed operations, so you can skip the handles you do not need. Handles are named `n`, `ne`, `e`, `se`, `s`, `sw`, `w`, `nw`.

A click never changes the frame, even with snapping on and a slightly shaky pointer. Once the pointer passes `dragThreshold`, the frame follows it from the point where it was pressed. Unmounting mid-interaction emits `cancel`. The default `interactiveSelector` does not treat `contenteditable="false"` as editable.

## Constraints

- `bounds` is a `Frame`. A move is pushed back inside. A resize stops the dragged edge at the bounds and keeps the opposite edge fixed. A rotation turns around the center and is then pushed back inside. If the turned frame cannot fit, it stops at the closest angle that does. A frame that already does not fit at its current angle rotates freely.
- `rotationStep` applies to pointer and keyboard rotation. Each key press goes to the next multiple. `Shift` uses 15° instead.
- `operations` limits the frame to some of `move`, `resize`, `rotate` and `skew`. All are allowed by default.

## Modifiers

Same semantics as Figma, on by default. Pressing or releasing a modifier mid-drag applies immediately, without moving the pointer.

- `Shift` while resizing keeps the aspect ratio. While rotating, snaps to 15°. While moving, locks to one axis.
- `Alt` while resizing scales from the center.
- `Escape` cancels the interaction and restores the initial frame.

## Keyboard

| Keys                   | Action                                                                      |
| ---------------------- | --------------------------------------------------------------------------- |
| Arrows                 | Move by 1                                                                   |
| `Shift` + Arrows       | Move by 10                                                                  |
| `Alt` + Arrows         | Resize from the bottom-right                                                |
| `Cmd`/`Ctrl` + `[` `]` | Rotate by 1° or to the next multiple of `rotationStep`, by 15° with `Shift` |
| `Enter`                | Start a keyboard transaction, `Enter` again confirms it                     |
| `Escape`               | Cancel the keyboard transaction and restore the initial frame               |

Without `Enter`, every key press is its own transaction. After `Enter`, all keys belong to one transaction until it is confirmed, cancelled or the element loses focus, so undo sees a single step. `getKeyboardProps()` returns `onKeyDown` and `onBlur`: if you add your own, call these too.

## Inertia

```tsx
useFrame({ frame, onChange, inertia: true });
useFrame({ frame, onChange, inertia: { timeConstant: 300, minSpeed: 200 } });
```

When the pointer is released while it moves, the frame continues in the same direction, slows down and stops. `useFrame`, `useGroup` and `Transformer` take the option. It only applies to moves with a pointer.

| Option         | Default | Description                                                        |
| -------------- | ------- | ------------------------------------------------------------------ |
| `timeConstant` | `200`   | Milliseconds. The frame travels its release speed times this value |
| `minSpeed`     | `100`   | Screen pixels per second. A slower release stops at once           |
| `maxSpeed`     | `4000`  | Screen pixels per second. A faster release counts as this          |

- Every step goes through the same path as the drag. `bounds`, `snap` and the axis lock of `Shift` apply on the way, and the frame rests on a snapped position. It ends early when it can go no further.
- The glide belongs to the transaction of the drag. It keeps sending `update`, `isActive` stays `true`, and there is one `end` when it stops, so undo sees a single step.
- A new press anywhere stops the frame where it is and ends the transaction. `Escape` cancels it and restores the initial frame. Unmounting, `disabled` and `cancel()` stop the frame where it is and send `end`, because the pointer was already released.
- Nothing glides for people who set `prefers-reduced-motion`.

## Skew

A frame can have two more numbers, `skewX` and `skewY`, in degrees. Both are optional and `0` when they are missing, so frames without them work as before.

```tsx
const box = useFrame({ frame, onChange });

<span {...box.getSkewProps('n')} />;
<Transformer frame={frame} onChange={setFrame} skew />;
```

`getSkewProps(handle)` takes `n`, `e`, `s` or `w`. The top and bottom edges change `skewX`, the sides change `skewY`, and the opposite edge stays in place. `Transformer` adds one invisible strip per edge, `.frameable-skew`, with the `skew` prop. `Shift` goes in steps of 15°, and `Alt` skews around the center. There are no skew keys, so offer a number field, or call `skew(frame, { handle, delta })` from your own shortcut.

- **Order.** The frame is skewed first and rotated after, around its center: `rotate(r) skew(x, y)` in CSS. `width` and `height` are the size before the skew. `toStyle` and `toSVGTransform` include it.
- **Limits.** The handles stop at 80° and before the shape becomes flat. If you set the numbers yourself, keep `tan(skewX) * tan(skewY)` below `1`.
- **Bounding box.** `aabb` is the box around the slanted corners. `bounds`, `snapToFrames`, `snapToBounds`, `snapToSpacing`, `alignFrames` and `distributeFrames` use that box. Marquee selection uses the slanted shape itself.
- **Snapping.** Moves and resizes of a skewed frame snap. The skew itself does not: the built-in snappers pass it through, and a custom snapper receives `kind: 'skew'`.
- **Groups.** A skewed member follows every resize of its group exactly, by changing its skew. A group can be skewed too, which skews its members. Its outline is a plain box again after the release.
- **Pinch and cursors.** `usePinch` keeps the skew. `handleCursor` only follows the rotation.
- **Undo.** A skew transaction always has `skewX` and `skewY` in `initial` and `frame`, so you can also restore a frame that you mutate in place.

## `useWarp(options)`

Moves the four corners of a frame freely, for perspective and distortion. The warp is a separate value that you keep next to the frame, so `Frame` does not change.

```tsx
import { CORNERS, toWarpedStyle, useWarp } from 'frameable';

const [warp, setWarp] = useState<Warp>({});
const { corners, getCornerProps } = useWarp({ frame, warp, onChange: setWarp });

<div style={toWarpedStyle(frame, warp)} />;
{
  CORNERS.map((corner, index) => {
    const { style, ...props } = getCornerProps(corner);
    const { x, y } = corners[index]!;
    return (
      <span key={corner} {...props} style={{ ...style, position: 'absolute', left: x, top: y }} />
    );
  });
}
```

```ts
type Corner = 'nw' | 'ne' | 'se' | 'sw';
type Warp = Partial<Record<Corner, { x: number; y: number }>>;
```

Each entry is how far that corner is from the corner of the frame, as a fraction of its width and height. `{ ne: { x: -0.2, y: 0 } }` pulls the top right corner in by a fifth of the width. Because of that, the warp follows when the frame moves, resizes, rotates or skews.

It takes `frame`, `warp`, `onChange`, `onTransaction`, `dragThreshold`, `disabled` and `surface`, and returns `{ corners, isActive, transaction, cancel, getCornerProps }`. `corners` are the four points in surface units, in the order of `CORNERS`: `nw`, `ne`, `se`, `sw`. Transactions have the kind `warp`, with `corner`, `initial` and `warp`. Arrows move a focused corner by 1, or by 10 with `Shift`, and each press is its own transaction. `Escape` cancels a drag.

`toWarpedStyle(frame, warp)` is `toStyle` plus a `matrix3d`, so the content of the element is projected too. Draw the corner handles outside of that element, or they are distorted with it. On canvas or SVG, draw the polygon of `warpedCorners(frame, warp)`.

- A corner stops before the shape folds over itself. Shapes with a dent are not supported, also when you set the numbers yourself.
- Everything else only knows the frame. `bounds`, snapping, selection, groups and the handles of `useFrame` ignore the warp. `warpedBounds(frame, warp)` is the box around the warped shape. Return it from `getFrame` in `useSelection` to select by what is visible.
- Dragging a corner has no snapping and no bounds.

## Snapping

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

## `Guides`

Draws the guides that hooks and snappers return. Render it inside the same transformed element as your frames.

```tsx
import 'frameable/transformer.css';

<Guides guides={f.guides} zoom={zoom} />;
```

Pass `zoom` to keep lines one screen pixel wide, and `bounds` to limit guides without an extent. Set the color with `--frameable-guide-color`. Equal-spacing guides get the class `frameable-guide--gap` and their distance in `data-frameable-gap`, so a label is one CSS rule: `.frameable-guide--gap::after { content: attr(data-frameable-gap); }`. To draw them yourself, use `guideToStyle(guide, { thickness, bounds })`.

## `useSelection(options)`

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

## `useGroup(options)` and `Transformer`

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
- Resizing never adds a [skew](#skew) to a member that has none, so a non-uniform scale is only exact for members aligned to the group axes in quarter turns. `nonUniformScale` decides what happens otherwise. `'lock'` (default) keeps the aspect ratio of the group while any member is turned off the group axes, so every resize stays exact. `'approximate'` allows free resizing and fits each turned member to its stretched axis, keeping its area. When all members share one rotation, the group adopts it and resizes freely and exactly.
- `Transformer` also works alone with `frame` and `onChange`, accepts every `useFrame` option plus `handles`, `rotate`, [`skew`](#skew), `draggable`, `zoom`, `className` and `onGuidesChange`. Pass the viewport `zoom` so handles and outline keep their on-screen size. It hides the handles for operations that `constraints.operations` excludes. Style it with `--frameable-color` and `--frameable-handle-size`, which can be set on any ancestor. Handle cursors follow the rotation of the frame. If you draw your own handles, `handleCursor(handle, rotation)` returns the cursor.
- When `useGroup` is called in the component that renders `Surface`, pass it the `surface` ref, or it will ignore the zoom and pan.

## Align and distribute

```ts
import { alignFrames, distributeFrames } from 'frameable';

alignFrames(frames, 'left');
alignFrames(frames, 'middle', artboard);
distributeFrames(frames, 'x');
distributeFrames(frames, 'y', 24);
```

Both return the new frames in the same order. Alignments are `left`, `center`, `right`, `top`, `middle` and `bottom`, against the box around all frames or a reference frame. `distributeFrames` keeps the outermost frames in place and equalizes the gaps between them, or uses the gap you pass. Rotated frames are measured by their bounding box.

## `useSortable(options)`

Reorders lists and moves items between them, with the pointer and the keyboard.

```tsx
import { arrangeFrames, toStyle, useSortable } from 'frameable';

const column = { x: 0, y: 0, width: 200, height: 600, rotation: 0 };
const sizes = tasks.map(() => ({ width: 200, height: 48 }));
const frames = new Map(
  arrangeFrames(sizes, { gap: 8 }).map((frame, index) => [tasks[index]!.id, frame])
);

const list = useSortable({
  lists: [{ id: 'tasks', items: tasks, frame: column }],
  getFrame: task => frames.get(task.id)!,
  onChange: ([next]) => setTasks([...next!.items]),
});

{
  tasks.map(task => {
    const { style, ...props } = list.getItemProps(task);
    const frame = list.activeId === task.id ? list.draggedFrame : null;
    return (
      <div
        key={task.id}
        {...props}
        style={{ ...toStyle(frame ?? frames.get(task.id)!), ...style }}
      />
    );
  });
}
```

As everywhere else, the geometry is yours. `getFrame` says where an item is laid out, in surface units, and the pointer goes through `Surface`, so sorting works under any zoom. `arrangeFrames(sizes, { x, y, columns, gap })` computes frames for a column by default, a grid with `columns`, or a row with `columns: Infinity`. For a list that CSS lays out, return `offsetLeft`, `offsetTop`, `offsetWidth` and `offsetHeight` of each element.

| Option                | Description                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `lists`               | `{ id, items, frame?, direction?, label? }[]`. `direction` is `'vertical'` (default), `'horizontal'` or `'grid'`             |
| `getFrame`            | The frame where an item is laid out. Read once, when an interaction starts                                                   |
| `onChange`            | Receives the next `lists` every time the order changes, also while dragging. Lists that did not change keep their identity   |
| `onTransaction`       | `sort` lifecycle with `itemId`, `label`, `from`, `to`, `initial`, `lists` and `frame`. `from` and `to` are `{ list, index }` |
| `getId`               | Required unless items have a string `id`. Ids are unique across all lists                                                    |
| `getLabel`            | Accessible name of an item. The id by default                                                                                |
| `dragThreshold`       | Screen pixels before a press becomes a drag. Default `3`                                                                     |
| `interactiveSelector` | Presses on matching elements inside an item never start a drag. Same default as `useFrame`                                   |
| `disabled`, `surface` | As in `useFrame`                                                                                                             |

Returns `{ activeId, draggedFrame, transaction, cancel, getItemProps }`. `draggedFrame` follows the pointer and is `null` with the keyboard. The other items are already in their next order, so `getFrame` gives each one its new place, and a CSS transition on `left` and `top` animates them.

The list closest to the center of the dragged item receives it. A list without `frame` uses the box around its items, so give a `frame` to lists that can be empty.

| Keys     | Action                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| `Enter`  | Lift the focused item, `Enter` again drops it                                                              |
| Arrows   | Move the lifted item. Sideways, or past the end of the list, it goes to the closest list in that direction |
| `Escape` | Put the item back, also during a drag                                                                      |

- One interaction is one transaction, and `initial` holds the lists before it. An item lifted with the keyboard is also dropped when it loses focus. The focus stays on it when it moves in the document.
- `onChange` starts from your current `lists`, so items that somebody else adds during a drag are kept.
- Spread `getItemProps` on a grip inside the item to drag only from there.
- To announce the moves, pass them to [`useAnnouncer`](#useannounceroptions): `const text = describeSort(transaction); if (text) announce(text);`.
- Moving an element in the document restarts its CSS transitions. To avoid it, render the items in the order of `transaction.initial` while a transaction is live.
- It is not a drop zone: it does not take files or elements that are not items.

## `usePinch(options)`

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

## `useAnnouncer(options)`

Screen reader announcements for the whole canvas. Render its live region once and pass it every transaction.

```tsx
const announcer = useAnnouncer();

useFrame({ frame, onChange, onTransaction: announcer.onTransaction });

<div {...announcer.getLiveRegionProps()} />;
```

By default it announces the keyboard mode, the position, size or angle after every key, and the result of pointer interactions, in English. Pass `format(transaction)` to translate or change the text, and return `null` to stay silent. `announce(message)` reads anything else. Pass the `usePinch` transactions to the same announcer, so that a pinch taking over a drag is not read as a cancellation.

## `useViewport(options)`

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

## `Surface`

Provides the coordinate system. Renders a `div`, accepts `viewport={{ zoom, pan }}` and any div props. Exposes `getMatrix()` through its ref so you can convert pointer positions yourself.

`Surface` accounts for its own border and scroll position, and for rotated ancestors. It is measured when an interaction starts and again when something scrolls, the window is resized or `viewport` changes, so a frame stays under the pointer while you scroll or zoom mid-drag. If you transform an ancestor by other means during a drag, call `invalidate()` on the ref.

## `frameable-core`

```bash
npm i frameable-core
```

Everything above is built on pure functions with no React and no DOM: `move`, `resize`, `rotate`, `pinch`, `applyBounds`, `runSnappers`, `alignFrames`, `groupBounds`, `applyToGroup`, `selectInMarquee`, `combineSelection`, `zoomAround`, `fitViewport`, `skew`, `moveCorner`, `moveItem`, `arrangeFrames`, viewport matrices and style helpers. Use it to build bindings for other frameworks or to precompute layouts on the server.
