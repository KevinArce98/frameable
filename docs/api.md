# Frameable API

Everything that `frameable` exports for React. [`frameable-vue`](https://www.npmjs.com/package/frameable-vue) has the same features as composables, with the differences listed in its README. [`frameable-core`](https://www.npmjs.com/package/frameable-core) is the math on its own.

- One element: [`useFrame`](#useframeoptions), [prop getters](#prop-getters), [transactions](#transactions), [constraints](#constraints), [flipping](#flipping), [modifiers](#modifiers), [keyboard](#keyboard), [touch](#touch), [duplicating](#duplicating), [changes from code](#changes-from-code), [inertia](#inertia), [skew](#skew), [`useWarp`](#usewarpoptions)
- Snapping: [snappers](#snapping), [`Guides`](#guides)
- Several elements: [`useSelection`](#useselectionoptions), [`useGroup` and `Transformer`](#usegroupoptions-and-transformer), [`useDraw`](#usedrawoptions), [align and distribute](#align-and-distribute), [`useSortable`](#usesortableoptions)
- The canvas: [server components](#server-components), [`Surface`](#surface), [zoomed canvases](#zoomed-canvases), [nested frames](#nested-frames), [iframes, windows and web components](#iframes-windows-and-web-components), [`useViewport`](#useviewportoptions), [`usePinch`](#usepinchoptions), [`useAnnouncer`](#useannounceroptions), [`useHistory`](#usehistoryoptions), [hit testing](#hit-testing)
- Reference: [accessibility](#accessibility), [attributes](#attributes), [types](#types), [browser support](#browser-support), [versions](#versions), [testing](#testing)

## `useFrame(options)`

| Option                | Type                   | Description                                                                                                                                     |
| --------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `frame`               | `Frame`                | Controlled value: `{ x, y, width, height, rotation }` in surface units, and `flipX` and `flipY` once it is mirrored                             |
| `onChange`            | `(frame) => void`      | Called when the frame changes, at most once per animation frame                                                                                 |
| `onTransaction`       | `(t) => void`          | Full lifecycle: `start`, `update`, `end`, `cancel` with `initial`, `frame`, `delta`, `modifiers`, `source`, see [transactions](#transactions)   |
| `onDuplicate`         | `(t) => void`          | Turns on `Alt` + drag to copy, see [duplicating](#duplicating)                                                                                  |
| `constraints`         | `Constraints`          | `minWidth`, `minHeight`, `maxWidth`, `maxHeight`, `aspectRatio`, `bounds`, `obstacles`, `operations`, `rotationStep`, `axis`, `flip`, see below |
| `snap`                | `Snapper \| Snapper[]` | Composable snapping, see below                                                                                                                  |
| `snapThreshold`       | `number`               | Snap distance in screen pixels. Default `4`                                                                                                     |
| `dragThreshold`       | `number`               | Screen pixels the pointer must travel before the frame changes. Default `3`. `0` reacts to the first pixel                                      |
| `pressDelay`          | `number`               | Milliseconds that a finger rests on the frame before it moves it, so that a swipe scrolls the page. Off by default, see [touch](#touch)         |
| `disabled`            | `boolean`              | Handlers stay attached but do nothing. Turning it on cancels a live drag. What a held key or a glide already did stays                          |
| `interactiveSelector` | `string \| false`      | Elements inside the frame, not its ancestors, that should receive pointer events instead of starting a drag                                     |
| `modifiers`           | `boolean`              | Set to `false` to turn off the modifiers below, also for the keyboard                                                                           |
| `keyboardSteps`       | `KeyboardSteps`        | `{ distance: 1, largeDistance: 10, angle: 1, largeAngle: 15 }` by default. Pass only the ones you change                                        |
| `inertia`             | `boolean \| object`    | Lets a thrown frame keep going and slow down. Off by default, see [inertia](#inertia)                                                           |
| `label`               | `string`               | Accessible name for the frame                                                                                                                   |
| `surface`             | `RefObject`            | The `Surface` ref. You rarely need it, see [which `Surface` a hook uses](#surface)                                                              |

Returns `{ frame, isActive, transaction, guides, operations, transform, cancel, getDragProps, getHandleProps, getRotateProps, getSkewProps, getKeyboardProps }`. Spread the prop getters on your elements, and pass them your own props, see [prop getters](#prop-getters). `operations` lists the allowed operations, so you can skip the handles you do not need. It stays the same while the frame is disabled, and `Transformer` hides its handles then. Handles are named `n`, `ne`, `e`, `se`, `s`, `sw`, `w`, `nw`.

A click never changes the frame, even with snapping on and a slightly shaky pointer, and sends nothing: `isActive` turns on and the transaction starts when the pointer passes `dragThreshold`. Once the pointer passes `dragThreshold`, the frame follows it from the point where it was pressed, and the click that the browser sends after the release is stopped. An `onClick` on the same element only runs for real clicks. The same goes for sortable items, warp corners, marquees and panning with `Space`. `cancel()` does what `Escape` does: the frame goes back to where the interaction started, and the transaction ends with `cancel`. Unmounting does the same to a live drag.

A press on something inside the frame that has its own use does not drag it. By default that is `input`, `textarea`, `select`, `button`, `a`, editable elements and anything with the attribute `data-frameable-ignore`. If you pass your own `interactiveSelector`, it replaces that list, except for `data-frameable-ignore`, which always counts. To add to it, start from the exported one: `` `${INTERACTIVE_SELECTOR}, .my-widget` ``. A frame that is itself a `<button>` or a link can be dragged from its icon or text. A frame that is editable cannot be dragged from its text, and keeps its keys. `contenteditable="false"` does not count as editable.

A press that a frame takes stops there. It does not reach the `onPointerDown` of the elements around it, so that a frame inside another one moves alone. To react to every press, listen in the capture phase. A disabled frame takes nothing: the press goes on. A marquee can start on top of it, and a click selects the item under it, or clears the selection when there is none.

Apply the value of `onChange` right away. If you put it off, for example inside `startTransition`, the next input starts from the old value and some of it is lost. To keep a heavy canvas responsive, defer what is expensive to draw instead, with `useDeferredValue`. This goes for every hook that takes a value and an `onChange`.

## Prop getters

Every `get…Props` of the React hooks takes your own props as its last argument and merges them:

```tsx
<div {...box.getDragProps({ className: 'box', style: toStyle(frame), onPointerDown: select })} />;
<div {...box.getDragProps(box.getKeyboardProps(sel.getItemProps(item)))} />;
```

- Handlers of both run, yours first. Call `event.preventDefault()` in yours to skip the interaction. `style` is merged, and `touch-action: none` stays, which touch drags need.
- Your `role`, `tabIndex`, `id` and `aria-*` replace the ones of the hook, so this is where you translate them. The `data-frameable*` attributes cannot be replaced.
- A prop written after the spread replaces the one of the hook without merging. `<div {...box.getDragProps()} style={…}>` loses `touch-action`.
- In Vue the getters take no props. Use `mergeProps` of Vue.

## Transactions

Every hook reports its changes the same way. `AnyTransaction` is the union of all of them, and `kind` tells them apart:

| `kind`                                        | Type                   | Before and after        |
| --------------------------------------------- | ---------------------- | ----------------------- |
| `move`, `resize`, `rotate`, `skew` or `pinch` | `Transaction`          | `initial`, `frame`      |
| The same, from `useGroup`                     | `GroupTransaction`     | The same, and `members` |
| `select`                                      | `SelectionTransaction` | `initial`, `selected`   |
| `sort`                                        | `SortTransaction<T>`   | `initial`, `lists`      |
| `warp`                                        | `WarpTransaction`      | `initial`, `warp`       |

- All of them have `id`, `kind`, `phase`, `modifiers` and `source`. There is one `start` and one `end` or `cancel`, with the same `id`, and `update` only when something changed.
- A press that never moves sends nothing. A keyboard mode opened with `Enter` and closed without a change still sends `start` and `end`, with an empty `delta`.
- An `id` has a random part, so ids from other page loads or clients do not clash.

## Constraints

- `minWidth`, `minHeight`, `maxWidth` and `maxHeight` are in surface units.
- `aspectRatio` is the width divided by the height, or `'preserve'` to keep the one that the frame has when the resize starts.
- `bounds` is a `Frame`. If it is rotated, the box around it counts. A move is pushed back inside. A frame larger than its bounds can move for as long as it covers them, which is what a crop tool needs. A resize stops the dragged edge at the bounds and keeps the opposite edge fixed. A rotated frame gets the closest size that fits. A rotation turns around the center and is then pushed back inside. If the turned frame cannot fit, it stops at the closest angle that does. A frame that already does not fit at its current angle rotates freely.
- `obstacles` is a list of frames that this one cannot overlap. Pass the other frames, without its own. A move goes to the closest free place: the frame slides along an obstacle, and crosses it when the pointer is past its middle. A resize, a skew and the scale of a pinch stop at it. A rotation turns around the center, is pushed away from it, and stops when there is no room. Snapping, the keyboard and a throw respect it too. Turned frames count as the box around them. A frame that already overlaps an obstacle leaves it with its next move.
- `rotationStep` applies to pointer and keyboard rotation. Each key press goes to the next multiple. `Shift` uses 15° instead.
- `operations` limits the frame to some of `move`, `resize`, `rotate` and `skew`. All are allowed by default.
- `axis: 'x'` or `axis: 'y'` allows moving along one axis only, with the pointer, the keyboard and two fingers. Snapping cannot move the frame off it.
- `flip: true` lets a resize go past the opposite edge, see below.

To find a free place for a new frame, call `avoidFrames(frame, obstacles, { bounds, axis })`. It returns the closest one, or `null` when `bounds` has no room left:

```ts
const free = avoidFrames(
  newFrame,
  items.map(item => item.frame),
  { bounds: artboard }
);
```

## Flipping

With `constraints: { flip: true }`, dragging a handle past the opposite edge mirrors the frame instead of stopping at zero. The size stays positive and the frame gets `flipX` or `flipY`.

`toStyle` ignores both, so handles inside the element stay where they are. Mirror the content instead:

```tsx
<div style={toStyle(frame)}>
  <img style={{ transform: toFlipTransform(frame) }} src={src} />
</div>
```

A flip that has no room inside `bounds` does not happen. Resizing from the keyboard never flips. A group mirrors each of its members, including their skew.

With `flip`, a resize always has `flipX` and `flipY` in `initial` and `frame`, so you can also restore a frame that you mutate in place.

## Modifiers

Same semantics as Figma, on by default. Pressing or releasing a modifier mid-drag applies immediately, without moving the pointer.

- `Shift` while resizing keeps the aspect ratio. While rotating, snaps to 15°. While moving, locks to one axis.
- `Alt` while resizing scales from the center. While moving, it drags a copy if you pass `onDuplicate`.
- `Cmd` or `Ctrl` turns snapping off while it is held. Snappers are not called. On a Mac, `Ctrl` + click opens the context menu, so a press with it starts nothing: press first and hold `Ctrl` after, or use `Cmd`.
- `Escape` cancels the interaction and restores the initial frame. The hook takes the key before your own listeners and calls `preventDefault()` on it, so check `event.defaultPrevented` before you close a dialog with it.

## Keyboard

| Keys                   | Action                                                                      |
| ---------------------- | --------------------------------------------------------------------------- |
| Arrows                 | Move by 1                                                                   |
| `Shift` + Arrows       | Move by 10                                                                  |
| `Alt` + Arrows         | Resize from the bottom-right, along the sides of the frame                  |
| `Cmd`/`Ctrl` + `[` `]` | Rotate by 1° or to the next multiple of `rotationStep`, by 15° with `Shift` |
| `Enter`                | Start a keyboard transaction, `Enter` again confirms it                     |
| `Escape`               | Cancel the keyboard transaction and restore the initial frame               |

`keyboardSteps` changes the distances and angles. Arrows with `Cmd` or `Ctrl` are left to the browser. Without `Enter`, every key press is its own transaction, from the press to the release, so holding an arrow is one step of undo. After `Enter`, all keys belong to one transaction until it is confirmed, cancelled or the element loses focus, so undo sees a single step. Each `update` has the `kind` of its key, and the `end` the one of the whole change, chosen as in [`transform`](#changes-from-code). `getKeyboardProps()` returns `onKeyDown` and `onBlur`: pass your own to the getter, or call these too.

It also returns the role, the label and `aria-roledescription`, in English. To translate one, pass yours: `box.getKeyboardProps({ 'aria-roledescription': 'marco móvil' })`. The same works for the items of `useSortable` and the corners of `useWarp`. `Transformer` takes them as props. While `disabled` is on, the element has `aria-disabled` and touches scroll the page as usual.

## Touch

Frames, handles and sortable items have `touch-action: none`, so a finger that lands on one moves it and does not scroll the page. When they fill a page that scrolls, nothing is left to scroll with. With `pressDelay`, the finger has to rest first:

```tsx
useFrame({ frame, onChange, pressDelay: 250 });
```

- A swipe scrolls the page and a tap is a click. When the finger rests for that long, the transaction starts and `isActive` turns on, before the finger moves. Use it to lift the frame on screen, so that people see that they can move it.
- From then on the page stays still until the release. A release without a movement changes nothing and does not click.
- The mouse and the handles never wait. A pen does, because it scrolls pages too.
- `useFrame`, `useGroup`, `useSortable` and `Transformer` take it. Their props have `user-select: none` instead of `touch-action: none`, so that resting on a text does not select it.
- An ancestor with `touch-action: none` still stops the page from scrolling, and `getSurfaceProps()` of `useSelection` sets it for the marquee. On a canvas, use [`panOnDrag: 'background'`](#useviewportoptions) instead: a swipe pans the canvas, also over a frame that waits for the finger to rest.

Two fingers belong to [`usePinch`](#usepinchoptions) and [`useViewport`](#useviewportoptions).

## Duplicating

```tsx
useFrame({
  frame: item.frame,
  onChange,
  onDuplicate: ({ initial }) => insertBefore(item, { ...item, id: newId(), frame: initial }),
});
```

`Alt` + drag moves the original as usual. When it ends, `onDuplicate` is called once, after `onChange` and before the `end` transaction, and you insert the copy where the drag started. While `Alt` is held, transactions have `duplicate: true`, so you can draw a ghost at `transaction.initial`. Releasing `Alt` or pressing `Escape` leaves nothing to clean up. In `useGroup`, the transaction also has `members`, with one `{ id, initial, frame }` per copy.

## Changes from code

Number fields, buttons and scripts can change a frame through the same lifecycle as a drag, so undo and sync see them:

```tsx
const box = useFrame({ frame, onChange, onTransaction });

box.transform({ x: 120, rotation: 0 });
```

`transform(changes)` emits one transaction with the source `'programmatic'`. Its kind is `resize` when the size or a flip changes. If not, it is `rotate` when the rotation changes, `skew` when the skew does, and `move` otherwise. Pass everything that changes in one call. It applies the values as they are, without constraints or snapping. It does nothing while the frame is disabled, a pointer that already moved is dragging it, it is gliding or nothing would change. `useAnnouncer` does not read these transactions.

Pass `{ constrain: true }` to respect the [constraints](#constraints) of the frame, for example in a number field:

```tsx
box.transform({ width: 5000 }, { constrain: true });
```

- Sizes stop at their minimum and maximum, and at `bounds` and `obstacles`. The position is then pushed inside.
- With a locked aspect ratio, a new width also sets the height, and a new height the width. If you pass both, the width wins.
- The rotation goes to the closest multiple of `rotationStep`, and to the closest angle that fits in `bounds`.
- What `operations` and `axis` do not allow is left out. A flip only needs `resize`.
- Only what you change is limited: a frame that was already too small can still be moved.

The same function is exported as `constrain(frame, changes, constraints)`.

For a group, `transform` changes the group box, and [`arrange`](#align-and-distribute) changes each member.

A frame always turns around its center. To turn it around another point from code, such as one of its corners, put a group box without size there and turn that:

```ts
const pivot = { x: 120, y: 80, width: 0, height: 0, rotation: 0 };
const [turned] = applyToGroup([frame], pivot, { ...pivot, rotation: 15 });
```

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

- Every step goes through the same path as the drag. `bounds`, `axis`, `snap` and the modifiers held at the release apply on the way, and the frame rests on a snapped position. It ends early when it can go no further.
- The glide belongs to the transaction of the drag. It keeps sending `update`, `isActive` stays `true`, and there is one `end` when it stops, so undo sees a single step. With `Alt`, `onDuplicate` is called when it stops.
- A new press anywhere stops the frame where it is and ends the transaction. `Escape` and `cancel()` restore the initial frame. Unmounting and `disabled` stop the frame where it is and send `end`, because the pointer was already released.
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

Each entry is how far that corner is from the corner of the frame, as a fraction of its width and height. `{ ne: { x: -0.2, y: 0 } }` pulls the top right corner in by a fifth of the width. Because of that, the warp follows when the frame moves, resizes, rotates or skews. A flip mirrors the content and leaves the warp as it is.

It takes `frame`, `warp`, `onChange`, `onTransaction`, `dragThreshold`, `keyboardSteps`, `disabled` and `surface`, and returns `{ corners, isActive, transaction, transform, reset, cancel, getCornerProps }`. `corners` are the four points in surface units, in the order of `CORNERS`: `nw`, `ne`, `se`, `sw`. Transactions have the kind `warp`, with `corner`, `initial` and `warp`. Arrows move a focused corner by 1, or by 10 with `Shift`, and each press is its own transaction. `keyboardSteps: { distance, largeDistance }` changes both. To announce the result, pass `onTransaction` of [`useAnnouncer`](#useannounceroptions). `Escape` cancels a drag.

`transform(changes)` moves corners from code, in one transaction with the source `'programmatic'` and without a `corner`. The corners that you leave out stay where they are. `reset()` takes the whole shape back to its frame.

`toWarpedStyle(frame, warp)` is `toStyle` plus a `matrix3d`, so the content of the element is projected too. Draw the corner handles outside of that element, or they are distorted with it. On canvas or SVG, draw the polygon of `warpedCorners(frame, warp)`.

- A corner stops before the shape folds over itself, and slides along that limit. Shapes with a dent are not supported, also when you set the numbers yourself.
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

| Snapper                                     | Snaps                                                                                                                                              |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snapToGrid(size, { origin })`              | The top left corner of the box when moving, and the dragged edges when resizing, to the lines of the grid. It goes first in the list               |
| `snapToFrames(frames, { edges, centers })`  | Edges and centers to other frames, when moving and resizing, also rotated or with a locked aspect ratio                                            |
| `snapToBounds(bounds, { edges, centers })`  | The same against one container. Its guides span the whole container                                                                                |
| `snapToSizes(frames)`                       | The width and the height of other frames when resizing, with a guide along both frames. Put it before `snapToFrames`, so that an aligned edge wins |
| `snapToSpacing(frames)`                     | Equal gaps between neighbors when moving and resizing, with one guide per gap                                                                      |
| `snapToLines(lines)`                        | Edges and centers to `{ axis, position }` lines, such as the ones a user drags from a ruler                                                        |
| `snapToRotation(references, { threshold })` | The angle to other frames or to angles in degrees, also at quarter turns from them. `threshold` is `3` degrees                                     |

`snapThreshold` is in screen pixels, converted to surface units through the current zoom. While resizing, it is how far the size may change to reach a target. `snapToGrid({ x: 8, y: 0 })` snaps one axis: a step that is not above `0` leaves its axis free. The lines of the grid go through `origin`, which is `{ x: 0, y: 0 }` by default. A turned frame has no edges along the grid, so its size snaps to steps instead. Holding `Cmd` or `Ctrl` turns snapping off. Keyboard nudges are never snapped. The built-in snappers read the frames you pass on their first use, so creating one for every box on every render is cheap. Snappers run in order and each one receives the result of the previous one, so the last to move an axis wins and guides that no longer apply are dropped. The grid always moves the frame, so put it first: the others measure their distance from the frame under the pointer, and can take it off the grid. A snap that would break `minWidth`, `maxHeight`, `rotationStep` or a locked aspect ratio, or push the frame further out of `bounds`, is discarded. That is decided per axis. A custom snapper is a pure function. Return `null` to pass through.

```ts
const snapToBaseline: Snapper = (candidate, ctx) => {
  if (ctx.kind !== 'move') return null;
  const y = Math.round(candidate.y / 4) * 4;
  return { frame: { ...candidate, y }, guides: [{ axis: 'y', position: y }] };
};
```

The second argument tells what is going on:

| Field                 | Description                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| `kind`, `handle`      | The operation, and the handle that is dragged. After a flip, the handle on that side                      |
| `threshold`           | `snapThreshold` in surface units                                                                          |
| `initial`             | The frame before the interaction                                                                          |
| `unsnapped`           | The frame under the pointer, before any snapper. Measure from it, or a snapper before yours adds its pull |
| `modifiers`, `source` | The keys that are held, and `'pointer'`                                                                   |
| `aspectRatio`         | Set while the ratio is locked, by a constraint or by `Shift`. Keep it, or the result is discarded         |

## `Guides`

Draws the guides that hooks and snappers return. Render it inside the same transformed element as your frames.

```tsx
import 'frameable/transformer.css';

<Guides guides={f.guides} zoom={zoom} />;
```

Pass `zoom` to keep lines one screen pixel wide, and `bounds` to limit guides without an extent. Set the color with `--frameable-guide-color`. Equal-spacing guides get the class `frameable-guide--gap` and their distance in `data-frameable-gap`, so a label is one CSS rule: `.frameable-guide--gap::after { content: attr(data-frameable-gap); }`. Equal-size guides get `frameable-guide--size` and their length in `data-frameable-size`. `formatLength(length, guide)` changes the text of both, for example to show another unit: `<Guides guides={f.guides} formatLength={length => `${length / 10} cm`} />`. `className` goes to every guide.

To draw them yourself, use `guideToStyle(guide, { thickness, bounds })`, or read the guide:

| Field        | Description                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `axis`       | The axis that the snap moved the frame along. An alignment on `'x'` is a vertical line. A gap or a size on `'x'` is a horizontal one |
| `position`   | Where the line is on the other side: the `x` of a vertical line, or the `y` of a horizontal one                                      |
| `from`, `to` | Its ends. A guide without them goes across the canvas                                                                                |
| `kind`       | `'gap'` or `'size'` have a length to label. `'align'`, or none, is an alignment                                                      |
| `frames`     | The frames that it aligns with or measures, the same objects that the snapper received. A line of `snapToLines` has none             |

With `frames` you can mark what the frame snaps to. Compare them like this only if your frames are the same objects from one render to the next, as when they come from your state:

```tsx
const matched = new Set(f.guides.flatMap(({ frames = [] }) => frames));

otherFrames.map((frame, index) => (
  <div key={index} data-matched={matched.has(frame)} style={toStyle(frame)} />
));
```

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
    <Box key={item.id} {...sel.getItemProps(item)} />
  ))}
  {sel.marquee && <div style={toStyle(sel.marquee)} />}
</Surface>;
```

| Option                 | Description                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `items`, `getFrame`    | What can be selected, and the frame of each item in surface units. The last item is the one on top                                               |
| `selected`, `onChange` | The ids of the selected items. A marquee reports every change while it is drawn                                                                  |
| `getId`                | Required unless items have a string `id`                                                                                                         |
| `mode`                 | `'intersect'` (default) or `'contain'`                                                                                                           |
| `additive`             | `true` works as if `Shift` was held: a tap adds an item or takes it out, and a marquee adds. For a button that selects several on a touch screen |
| `surface`, `viewport`  | You rarely need them, see [which `Surface` a hook uses](#surface). Pass `viewport` when there is no `Surface`                                    |
| `onTransaction`        | `select` lifecycle with `initial`, `selected` and `marquee`, for every change of the selection                                                   |
| `dragThreshold`        | Screen pixels before a press becomes a marquee. Default `3`                                                                                      |
| `interactiveSelector`  | Presses on matching elements never start a marquee. Same default as `useFrame`                                                                   |
| `selectedDescription`  | What a screen reader says about a selected item. `'selected'` by default                                                                         |
| `disabled`             | The handlers do nothing. Turning it on drops a live marquee                                                                                      |

Returns `{ selected, marquee, isSelected, selectAll, clear, cancel, getSurfaceProps, getItemProps }`. `marquee` is the frame to draw, or `null`. `isSelected(id)` checks one item.

`Shift` + click toggles, and takes a selected item out on release, so `Shift` + drag moves the whole selection along one axis. On the background, `Shift` + drag adds, `Alt` + drag subtracts, `Escape` during a marquee restores the previous selection. Pressing a member of a multi-selection keeps the selection so you can drag the group. Releasing without dragging selects only that member, also when a draggable `Transformer` covers it. An item is selected when you press it, and the selection goes back if the finger pans the canvas or scrolls the page instead. `selectAll()` and `clear()` change the selection from code, and `cancel()` drops a live marquee. `getSurfaceProps(userProps)` and `getItemProps(item, userProps)` compose with your own handlers and `style`.

| Keys               | Action                                                |
| ------------------ | ----------------------------------------------------- |
| `Space`            | Select the focused item                               |
| `Shift` + `Space`  | Add the focused item, or remove it                    |
| `Cmd`/`Ctrl` + `A` | Select every item                                     |
| `Escape`           | Clear the selection, unless it cancels an interaction |

The keys work while the focus is inside the surface, which takes it when you press on an empty part of it. An item needs a `tabIndex` to be focused: `getKeyboardProps()` adds one. `Space` selects when it is released, so holding it to pan the canvas selects nothing. A marquee is one transaction from its first movement to its release. A click, a key, `selectAll()` and `clear()` send `start`, `update` and `end` at once, with the source `'pointer'`, `'keyboard'` or `'programmatic'`, and nothing when the selection stays the same.

- **Styles.** A selected item has the attribute `data-frameable-selected`, and every item has `data-frameable-item` with its id.
- **Locked and hidden items.** Leave them out of `items`. Do not drop them in `onChange`, because the hook would ask for them again.
- **Items without an element**, on a `<canvas>` for example. Leave out `getItemProps`, find the item with [`hitTest`](#hit-testing) in your own `onPointerDown`, and call `preventDefault()` when there is one, so that no marquee starts.
- **Context menus.** The right button changes nothing. Select the item in your `onContextMenu`.
- **Undo.** To restore the selection too, keep it in the `value` of [`useHistory`](#usehistoryoptions).

## `useGroup(options)` and `Transformer`

`useGroup` turns N items into one transformable frame and applies every change back to them. It calls `useFrame` internally, so it returns the same prop getters (`getDragProps`, `getHandleProps`, `getRotateProps`, `getSkewProps`, `getKeyboardProps`) plus `frame`, `guides`, `operations` and `isActive`. `Transformer` is the one styled component, built on the same controller.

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
- `group.frame` is `null` for an empty selection. It keeps its rotation after a transaction for as long as the items stay where the group left them, so repeated rotation pivots around the same point. If the items change from outside, it falls back to an unrotated bounding box. An `onChange` that rounds the frames counts as such a change. The order of the items does not.
- `group.transform(changes)` changes the group box from code, and `group.arrange(rearrange)` changes its members, see [align and distribute](#align-and-distribute). The box is never flipped itself, so `transform({ flipX: true })` mirrors the members every time you call it. Without `{ constrain: true }` it can also stretch a group whose ratio is locked.
- To drag the group from the members themselves, spread `group.getDragProps()` on each selected member and render `<Transformer draggable={false} />`. Members stay clickable and `Shift` + click keeps working.
- `constraints` apply to the group box. `memberConstraints` takes `minWidth`, `minHeight`, `maxWidth` and `maxHeight` for each member, and the group stops at the first one that reaches its limit, also in a pinch. `groupSizeLimits(frames, box, limits)` returns the limits of the box.
- Resizing never adds a [skew](#skew) to a member that has none, so a non-uniform scale is only exact for members aligned to the group axes in quarter turns. `nonUniformScale` decides what happens otherwise. `'lock'` (default) keeps the aspect ratio of the group while any member is turned off the group axes, so every resize stays exact. `'approximate'` allows free resizing and fits each turned member to its stretched axis, keeping its area. When all members share one rotation, the group adopts it and resizes freely and exactly.
- Give a `Transformer` that works alone a `key` with the id of its item: `<Transformer key={item.id} frame={item.frame} … />`. Without it, an interaction that is still live when you select another item, such as a glide, goes on with the new one.
- `Transformer` also works alone with `frame` and `onChange`, accepts every `useFrame` option plus `handles`, `rotate`, [`skew`](#skew), `draggable`, `zoom`, `className` and `onGuidesChange`. Pass the viewport `zoom` so handles and outline keep their on-screen size. `handles`, `rotate`, `skew` and `draggable` only say which grips it draws, and the keys still work. To forbid an operation, leave it out of `constraints.operations`, which also hides its handles. Any other DOM or ARIA attribute goes to its root element. Style it with `--frameable-color`, `--frameable-handle-size` and `--frameable-hit-size`, which can be set on any ancestor, or with the classes `frameable-transformer`, `frameable-handle`, `frameable-handle--se` and so on, and `frameable-rotate`. `--frameable-hit-size` is the invisible area that takes the pointer, 24 px by default and less on a frame shorter than 72 px on screen, so its body can still be dragged. Handle cursors follow the rotation of the frame. If you draw your own handles, `handleCursor(handle, rotation)` returns the cursor.
- Draw the handles after all the items, for one frame and for a group alike, or the items that come later cover them. For a frame that has its own `useFrame`, render `<Transformer controller={box} draggable={false} />` there, for example through a portal, and give the item `tabIndex={-1}` while its `Transformer` is on screen, so that `Tab` stops once.

## `useDraw(options)`

Draws a new frame by dragging. Turn it on while the drawing tool is active:

```tsx
const draw = useDraw({
  disabled: tool !== 'rectangle',
  onDraw: frame => {
    addItem(frame);
    setTool('select');
  },
  snap: snapToFrames(otherFrames),
  surface,
});

<Surface ref={surface} {...sel.getSurfaceProps(draw.getDrawProps())}>
  {draw.frame && <div className="preview" style={toStyle(draw.frame)} />}
  <Guides guides={draw.guides} />
</Surface>;
```

- `frame` is the live preview, or `null`, also while the drawing is still a line. `isActive` is `true` from the first movement to the release. `onDraw` receives the finished frame once, and `cancel()` or `Escape` drops it.
- A click draws nothing, unless you pass `defaultSize: { width, height }`. Then it draws a frame of that size with its corner at the press.
- `sizeThreshold` drops what is too small to be meant, in screen pixels. A drawing with a shorter side is not shown in `frame` nor handed to `onDraw`. One that never gets that long in any direction counts as a click. The limits `minWidth` and `minHeight`, which make a small drawing bigger, do not change that.
- `Shift` draws a square, `Alt` draws from the center and `Cmd` or `Ctrl` turns snapping off.
- `constraints` takes the size limits, `aspectRatio`, `bounds` and `obstacles`. `snap`, `snapThreshold`, `dragThreshold`, `modifiers` and `surface` work as in `useFrame`. The corner where you press snaps too, and a press on an obstacle starts at its edge.
- While it is on, a press draws even on top of an item, without selecting or moving it. A press on a control of the surface that is not inside an item, such as a button of a toolbar, does not draw: `interactiveSelector` sets which ones, as in `useFrame`. Turning it off mid-drag drops the drawing.
- Drawing needs a pointer. For the keyboard, let the button of the tool add a frame in the middle of the view, see [accessibility](#accessibility).

## Align and distribute

```ts
import { alignFrames, distributeFrames } from 'frameable';

alignFrames(frames, 'left');
alignFrames(frames, 'middle', artboard);
distributeFrames(frames, 'x');
distributeFrames(frames, 'y', 24);
```

To arrange a selection, pass them to the group. The change is one transaction with its `members`:

```ts
group.arrange(frames => alignFrames(frames, 'left'));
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
| `lists`               | `{ id, items, frame?, direction?, label?, reversed? }[]`. `direction` is `'vertical'` (default), `'horizontal'` or `'grid'`  |
| `getFrame`            | The frame where an item is laid out. Read once, when an interaction starts                                                   |
| `onChange`            | Receives the next `lists` every time the order changes, also while dragging. Lists that did not change keep their identity   |
| `onTransaction`       | `sort` lifecycle with `itemId`, `label`, `from`, `to`, `initial`, `lists` and `frame`. `from` and `to` are `{ list, index }` |
| `getId`               | Required unless items have a string `id`. Ids are unique across all lists                                                    |
| `getLabel`            | Accessible name of an item. The id by default                                                                                |
| `canDrop`             | `({ item, from, to }) => boolean`. Return `false` for a place that does not take the item                                    |
| `dragThreshold`       | Screen pixels before a press becomes a drag. Default `3`                                                                     |
| `pressDelay`          | Milliseconds that a finger rests before it lifts an item, so that a swipe scrolls the list. See [touch](#touch)              |
| `interactiveSelector` | Presses on matching elements inside an item never start a drag. Same default as `useFrame`                                   |
| `disabled`, `surface` | As in `useFrame`                                                                                                             |

Returns `{ activeId, draggedFrame, transaction, cancel, getItemProps, getListProps }`. Spread `getListProps(list.id)` on the box of each list: it has the role `list`, the `label` of the list as its name, and `aria-owns` with its items, which have the role `listitem`. A screen reader then says which list an item is in and how many there are, even when all the items are siblings on the canvas. `getItemProps` sets the `id` that `aria-owns` needs, so leave it. If the items are inside your own `<ul>`, you do not need `getListProps`. `draggedFrame` follows the pointer and is `null` with the keyboard. The other items are already in their next order, so `getFrame` gives each one its new place, and a CSS transition on `left` and `top` animates them.

An item changes places with a neighbor when it is half way to its new place, whatever their sizes. The list closest to the center of the dragged item receives it. A list without `frame` uses the box around its items, so give a `frame` to lists that can be empty. The order on screen is read from the frames, so a row that goes from right to left needs nothing. Add `reversed: true` to a list that starts at the bottom or on the right and can have a single item.

`canDrop` keeps the item in the last place that took it, and the arrow keys pass over the places that do not. `lists` already has the item in its live place during a drag, so leave it out when you count:

```ts
const canDrop = ({ item, to }: { item: Task; to: SortPosition }) =>
  to.list !== 'doing' || doing.items.filter(({ id }) => id !== item.id).length < 3;
```

| Keys     | Action                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| `Enter`  | Lift the focused item, `Enter` again drops it                                                              |
| Arrows   | Move the lifted item. Sideways, or past the end of the list, it goes to the closest list in that direction |
| `Escape` | Put the item back, also during a drag                                                                      |

- One interaction is one transaction, and `initial` holds the lists before it. An item lifted with the keyboard is also dropped when it loses focus. The focus stays on it when it moves in the document, and the page scrolls to keep it in view.
- `onChange` starts from your current `lists`, so items that somebody else adds during a drag are kept.
- Spread `getItemProps` on a grip inside the item to drag only from there.
- An idle item announces `Enter` through `aria-keyshortcuts`.
- To announce the moves, pass `onTransaction` of [`useAnnouncer`](#useannounceroptions).
- Moving an element in the document restarts its CSS transitions. To avoid it, render the items in the order of `transaction.initial` while a transaction is live.
- It is not a drop zone: it does not take files or elements that are not items.

## `usePinch(options)`

Two fingers move, scale and rotate one frame. Put the handlers on `Surface`, so fingers do not have to fit inside a small frame.

```tsx
const surface = useRef<SurfaceHandle>(null);
const pinch = usePinch({ frame, onChange, constraints, surface });

<Surface ref={surface} {...pinch.getPinchProps()} />;
```

- When the second finger lands, whatever the first one was doing is cancelled: the drag of a frame, a marquee, a sort, a warp or a drawing. If it was dragging the frame you pinch, the pinch continues from there without a jump. Anything else goes back to where it was. The hooks find each other, there is nothing to connect.
- `controller` is optional. It takes anything with a `cancel()`, or a list of them, to stop as well: your own gestures, for example. Pass the result of a `useFrame` there if your `onChange` changes the frame by 1 to 16 units, for example to a grid, so that the pinch still recognizes the drag it continues.
- Transactions have the kind `pinch`. `initial` is the frame before the first finger moved it, so undo restores everything in one step.
- To pinch a group, spread its options: `usePinch({ ...group.getPinchOptions(), surface })`. Every member follows, and transactions carry `members` as in any other group interaction.
- `snap` and `snapThreshold` work as in `useFrame`, and `pinch.guides` has the lines to draw. Snappers are asked about each part of the gesture, with the kinds `rotate`, `resize` and `move`, and no `handle`. `snapToFrames`, `snapToBounds`, `snapToLines` and `snapToSpacing` align the position and leave the scale to the fingers. `snapToRotation` sets the angle, `snapToSizes` the size and `snapToGrid` the size and the position. `getPinchOptions()` does not include the `snap` of the group: pass it to `usePinch` too.
- `constraints` work as in `useFrame`. Scaling is always uniform. `operations` turns off moving, scaling or rotating.
- `rotationThreshold` is how many degrees the fingers turn before the frame does, so that a resize does not leave a small rotation. `0` by default. The turn goes on from there without a jump, a little faster than the fingers, and is level with them again at half a turn.
- `canStart(fingers)` receives where both fingers are, in surface units, and returns `false` to leave them to something else. This pinches the frame when a finger is on it, and lets `useViewport` zoom the canvas when none is:

```ts
usePinch({
  frame,
  onChange,
  surface,
  canStart: fingers => fingers.some(point => containsPoint(frame, point, { margin: 24 })),
});
```

- When a finger lifts, the pinch ends. When it comes back while the other one stays, a new one starts.
- Returns `{ isActive, guides, cancel, getPinchProps }`.
- The handlers are capture-phase pointer props. `useSelection` also uses `onPointerDownCapture`, so compose them: `sel.getSurfaceProps(pinch.getPinchProps())`.

## `useAnnouncer(options)`

Screen reader announcements for the whole canvas. Render its live region once and pass it every transaction.

```tsx
const announcer = useAnnouncer();

useFrame({ frame, onChange, onTransaction: announcer.onTransaction });

<div {...announcer.getLiveRegionProps()} />;
```

By default it announces the keyboard mode, the position, size or angle after every key, and the result of pointer interactions, in English. Frames changed from code are not read. It takes the transactions of every hook. Pass `format(transaction)` to translate or change the text, and return `null` to stay silent. Call `describeTransaction(transaction)` in it to keep the default for the rest. `describeSort` and `describeWarp` give the text of those two kinds on their own. `announce(message)` reads anything else. Pass the `usePinch` transactions to the same announcer, so that a pinch taking over a drag is not read as a cancellation.

## `useHistory(options)`

Undo and redo for any value in your state. It keeps one step per transaction.

```tsx
const [items, setItems] = useState(initialItems);
const history = useHistory({ value: items, onChange: setItems });

useGroup({ items, getFrame, onChange: update, onTransaction: history.onTransaction });

<button onClick={history.undo} disabled={!history.canUndo}>
  Undo
</button>;
```

| Option     | Description                                                                           |
| ---------- | ------------------------------------------------------------------------------------- |
| `value`    | Everything that a step restores: one frame, the items, or the items and the selection |
| `onChange` | Receives the value to restore                                                         |
| `limit`    | How many steps it keeps. Default `100`                                                |

Returns `{ canUndo, canRedo, undo, redo, record, clear, onTransaction }`. The functions never change, so they are safe in effects.

- Pass `onTransaction` to every hook that changes `value`. Canceled transactions, and the ones that end where they started, leave no step. A drag that becomes a pinch is one step, and so are transactions that overlap. A change that you make as soon as a transaction ends, in the same handler, belongs to its step.
- Call `record()` right before a change that has no transaction, such as adding, deleting or coloring an item, and in `onDraw` of `useDraw`.
- `undo` and `redo` do nothing while a transaction is live.
- `clear()` forgets every step. Call it when you load another document.
- A step is the value itself, not a copy, so replace your items instead of mutating them.
- Restoring a step replaces the whole value, including what other people changed in the meantime. For shared documents, use the undo of your sync library, or store `initial` and `frame` of each transaction.
- There are no keys attached. To add them:

```ts
useEffect(() => {
  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
    if (event.target instanceof HTMLInputElement) return;
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}, [undo, redo]);
```

## Hit testing

`hitTest(items, point, getFrame, { margin })` returns the items under a point in surface units. The last one of the list comes first, because it is the one drawn on top. It reads the frames, not the DOM, and follows their rotation and skew.

```tsx
const matrix = surface.current!.getMatrix();
const point = screenToSurface({ x: event.clientX, y: event.clientY }, matrix);
const [top] = hitTest(items, point, item => item.frame);
```

`margin` widens every frame, in surface units. For a margin in screen pixels, divide it by the zoom. `containsPoint(frame, point, { margin })` checks a single frame.

`visibleFrame(viewport, size)` returns the part of the canvas that is on screen, for a surface of that size in pixels. With `selectInMarquee` it finds the items to render:

```ts
const view = visibleFrame(viewport, { width: 1200, height: 800 });
const shown = selectInMarquee(items, view, item => item.frame);
```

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

| Input                                          | Result                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------ |
| Wheel, or two fingers on a trackpad            | Pan. `Shift` turns a vertical wheel sideways. `wheel` changes it         |
| `Ctrl` or `Cmd` + wheel, or a trackpad pinch   | Zoom around the pointer                                                  |
| `Space` + drag, or drag with the middle button | Pan, also when it starts on a frame, without moving the frame            |
| Drag, or one finger, with `panOnDrag`          | Pan. The canvas moves after 3 pixels, so clicks still arrive             |
| Dragging, resizing or a marquee near an edge   | The canvas pans that way, faster closer to the edge                      |
| Two fingers on a touch screen                  | Pan and zoom, unless `usePinch` has something to transform               |
| `Cmd` or `Ctrl` + `+` `-` `0`                  | Zoom in, zoom out, back to 100%, while the focus is inside the `Surface` |
| Arrows, while the `Surface` itself has focus   | Pan by 40 pixels, or by 200 with `Shift`                                 |

| Option                 | Description                                                                                                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `viewport`, `onChange` | Controlled value, always reported with `zoom` and `pan`                                                                                                                                        |
| `surface`              | The `Surface` ref. Needed when the hook is called in the component that renders `Surface`                                                                                                      |
| `minZoom`, `maxZoom`   | `0.1` and `8` by default                                                                                                                                                                       |
| `autoPan`              | `true` by default. `false` turns off panning at the edges. `{ margin, speed }` sets the zone in screen pixels, `40`, and the top speed in pixels per second, `800`                             |
| `bounds`               | A `Frame` the view cannot leave. On an axis where all of it fits, it stays centered                                                                                                            |
| `wheel`                | `'pan'` by default. `'zoom'` zooms with the plain wheel. `'page'` leaves the plain wheel to the page, and `Ctrl` or `Cmd` + wheel still zooms. `false` leaves all of it, also a trackpad pinch |
| `panOnDrag`            | `false` by default. `true` pans from anywhere, like a hand tool, and nothing else reacts. `'background'` pans from anywhere that nothing else drags                                            |
| `touch`, `shortcuts`   | `true` by default. `false` leaves the fingers to the page, or turns off the keys that zoom and pan                                                                                             |
| `inertia`              | Lets the canvas go on and slow down after a pan with one finger, `Space` or the middle button. Off by default, with the options of [inertia](#inertia)                                         |
| `disabled`             | Turns off every input. `zoomTo`, `fit` and `reveal` keep working                                                                                                                               |

- `zoomTo(zoom, { point, duration })` keeps the content under `point`, in client pixels, in place. Without it, the center of the surface stays. `fit(frames, { padding, minZoom, maxZoom, duration })` centers one frame or several.
- `reveal(frames, { padding, duration })` pans just enough to show them, without zooming. Call it when you select an item in a list.
- `padding` is in screen pixels: a number, or `{ top, right, bottom, left }` to leave room for a panel.
- With `panOnDrag: 'background'`, a click on the background still clears the selection, and `Shift` + drag and `Alt` + drag still draw a marquee. In both modes, a press on an input, a button, a link or an element with `data-frameable-ignore` does not pan. When one of two fingers lifts, the other one goes on panning.
- `duration` animates the change, in milliseconds. A press on the canvas, any other input or `cancel()` stops it, and so does a `viewport` that you set in the meantime. It jumps to the end for people who prefer reduced motion.
- `panState` is `'idle'`, `'ready'` while `Space` is held or `panOnDrag` is `true`, or `'panning'`. Use it for the cursor.
- `Space` keeps its meaning in text fields and on focused buttons. The wheel does not pan over an element with `data-frameable-ignore`, so its content can scroll.
- Two fingers go to `usePinch` while it is enabled, and to the viewport otherwise. Pass `disabled: !frame` to `usePinch` when nothing is selected. A drag or a marquee started by the first finger is cancelled.

The arrow keys can take a frame out of view. To follow it:

```ts
useFrame({
  frame,
  onChange,
  onTransaction: ({ source, frame }) => {
    if (source === 'keyboard') view.reveal(frame, { padding: 24 });
  },
});
```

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

[`useViewport`](#useviewportoptions) adds the wheel, touch, space and drag, zoom to fit and panning at the edges.

## Nested frames

A frame can live inside another one and use its coordinates. Render the parent as a `Surface`, and the frames inside find it by themselves:

```tsx
<Surface {...parent.getDragProps({ style: toStyle(parentFrame) })}>
  <Child frame={childFrame} onChange={setChildFrame} />
</Surface>
```

`x` and `y` of the child start at the top left corner of the parent and turn with it. The child follows the pointer under any rotation, also while the outer canvas pans or zooms, and a drag that reaches the edge of that canvas pans it.

To move a frame into a parent or out of it, for example when it is dropped, convert it:

```ts
const inside = toChildSpace(frame, parentFrame);
const outside = toParentSpace(inside, parentFrame);
```

- The frame keeps its place, size and angle on the canvas.
- A mirrored parent mirrors its children. Add `toFlipTransform(parentFrame)` after the `transform` of `toStyle(parentFrame)`, so that the browser draws them that way. Leave out the one that is `'none'`, which CSS does not accept next to another.
- `bounds`, `obstacles` and the frames of a snapper have to use the same coordinates as the frame. Convert the ones that live somewhere else.
- A CSS border on the parent moves its children by its width. Draw it with `outline` instead.

[`nested.tsx`](../examples/react/src/examples/nested.tsx) is a complete example.

## `Surface`

Provides the coordinate system. Renders a `div`, accepts `viewport={{ zoom, pan }}` and any div props. Its ref is a `SurfaceHandle`, which you pass to the hooks as `surface`:

| Member                | Description                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getMatrix()`         | From surface units to the screen. `surfaceToScreen(point, matrix)` says where to put a toolbar next to a frame, and `screenToSurface(point, matrix)` goes back |
| `element()`           | The `div`, or `null` before it mounts                                                                                                                          |
| `invalidate()`        | Measures again. Call it when you transform an ancestor during a drag                                                                                           |
| `subscribe(listener)` | Calls you when the matrix may have changed, and returns the function that stops it                                                                             |
| `autoScrolls()`       | The value of `autoScroll`                                                                                                                                      |

A hook uses the first of these:

1. The `surface` that you pass.
2. The `Surface` around the component that calls the hook.
3. The `Surface` around the element, found at each press.

So a hook that you call above every `Surface` needs no option, except `useViewport`, which has no press to start from. Pass `surface` when that is not the one you want:

- The hook is called inside a canvas, but its elements are in another `Surface` further in.
- The hook is called above every `Surface`, and the frame is itself one. Dragging the frame and its handles works, but a pinch or a grip inside it needs the option.
- The hook is called above every `Surface`, the frame is inside another frame that is one, and it has handles but neither `getDragProps()` nor `getKeyboardProps()` on the element around them.

`useSurface()` returns the handle of the `Surface` around the component. `measureSurface(element, viewport)` returns the matrix of any element. To use your own element as a surface, pass a ref to an object with these members.

`Surface` accounts for its own border and scroll position, and for rotated ancestors. It is measured when an interaction starts and again when something scrolls, the window is resized or `viewport` changes, so a frame stays under the pointer while you scroll or zoom mid-drag.

Inside a native scroll container, or on a page that scrolls, dragging near an edge scrolls it, up to the size its content had when the drag started. Pass `autoScroll={false}` to turn it off, or `autoScroll={{ margin, speed }}` to change the zone, `40` pixels, and the top speed, `800` pixels per second. When `useViewport` controls the surface, its `autoPan` is used instead. A `Surface` inside that canvas scrolls first if it has its own scroll, and pans the canvas if it does not.

## Iframes, windows and web components

The hooks listen in the document of the element that you press, so a canvas also works inside an iframe or a window that you open and fill with a React portal or a Vue `Teleport`.

Inputs inside a web component count as inputs: pressing them does not drag, and they can take a space while `useViewport` is on. This needs an open shadow root. If a component has a closed one, put `data-frameable-ignore` on it.

## Server Components

Everything in `frameable` can be imported from a Server Component. The hooks and components are client modules. The functions of `frameable-core`, such as `toStyle`, `arrangeFrames` and `fitViewport`, are not, so you can call them on the server from the same import.

## Accessibility

The hooks give every interaction a role, a name and keys. What only the app knows is left to you:

| Interaction          | With the keyboard                     | Without dragging               | What you add                                                                  |
| -------------------- | ------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------- |
| Move, resize, rotate | Arrows, `Alt` + arrows, brackets      | `transform` in a number field  | A `label` for each frame                                                      |
| Skew                 | None                                  | `transform` in a number field  | The field                                                                     |
| Warp                 | Arrows on each corner                 | `transform` in a button        | A way to reset the shape                                                      |
| Select               | `Space`, `Shift` + `Space`            | Click, `Shift` + click         | `additive` for touch, if people select several items                          |
| Sort                 | `Enter`, arrows, `Enter`              | `moveItem` in a button or menu | A `label` for each list                                                       |
| Draw                 | None                                  | `defaultSize`, then a click    | A button that adds a frame in the middle of `visibleFrame(viewport, size)`    |
| Pan and zoom         | Arrows on the `Surface`, `Cmd` + keys | `zoomTo` and `fit` in buttons  | `tabIndex={0}`, a `role` and a label on the `Surface`, to reach it with `Tab` |

- Render the live region of [`useAnnouncer`](#useannounceroptions) once, and pass it the transactions of every hook.
- When you add an item, move the focus to it. When you delete the focused one, move it to the `Surface`.
- `Transformer` gives its handles 24 px for the pointer. If you draw your own, do the same, and divide it by the zoom.
- Nothing glides or animates for people who set `prefers-reduced-motion`.

## Attributes

What each getter puts on your element, besides handlers and `style`. In Vue they are the same:

| Getter                       | Attributes                                                                                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getKeyboardProps()`         | `role="group"`, `tabindex="0"`, `aria-label`, `aria-roledescription="movable frame"`, `aria-keyshortcuts="Enter"`                                                                                       |
| `getDragProps()`             | `data-frameable="move"`                                                                                                                                                                                 |
| `getHandleProps(handle)`     | `data-frameable="resize"`, `data-frameable-handle`                                                                                                                                                      |
| `getRotateProps()`           | `data-frameable="rotate"`                                                                                                                                                                               |
| `getSkewProps(handle)`       | `data-frameable="skew"`, `data-frameable-handle`                                                                                                                                                        |
| `getCornerProps(corner)`     | `role="group"`, `tabindex="0"`, `aria-label`, `aria-roledescription="movable corner"`, `aria-keyshortcuts`, `data-frameable="warp"`, `data-frameable-corner`                                            |
| `getItemProps(item)`, select | `data-frameable-item`, and on a selected one `data-frameable-selected` and `aria-description`                                                                                                           |
| `getSurfaceProps()`          | `tabindex="-1"`, `data-frameable-surface`                                                                                                                                                               |
| `getItemProps(item)`, sort   | `id`, `role="listitem"`, `tabindex="0"`, `aria-label`, `aria-roledescription="sortable item"`, `aria-keyshortcuts="Enter"`, `data-frameable="sort"`, and `data-frameable-sorting` on the one that moves |
| `getListProps(id)`           | `role="list"`, `aria-label`, `aria-owns`                                                                                                                                                                |
| `getLiveRegionProps()`       | `role="status"`, `aria-live="polite"`, `aria-atomic="true"`                                                                                                                                             |

While a hook is disabled, its elements have `aria-disabled` or `data-frameable-disabled`. Style with these attributes, but do not set them yourself, because the hooks read them. `Transformer` has `data-frameable-active` while it changes the frame.

The only one that is yours is `data-frameable-ignore`. A press on an element that has it, or on something inside, never starts a drag, a sort, a marquee, a pinch or a pan, whatever `interactiveSelector` says. `useDraw` still draws over it when it is inside an item.

## Types

All of them are exported, also the options and the result of each hook, as `UseFrameOptions` and `UseFrameResult`.

```ts
type Frame = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  skewX?: number;
  skewY?: number;
  flipX?: boolean;
  flipY?: boolean;
};

type Viewport = { zoom?: number; pan?: Point };

type Constraints = {
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  aspectRatio?: number | 'preserve';
  bounds?: Frame;
  obstacles?: readonly Frame[];
  operations?: readonly Operation[];
  rotationStep?: number;
  axis?: 'x' | 'y';
  flip?: boolean;
};

type Transaction = {
  id: string;
  kind: 'move' | 'resize' | 'rotate' | 'skew' | 'pinch';
  phase: 'start' | 'update' | 'end' | 'cancel';
  source: 'pointer' | 'keyboard' | 'programmatic';
  handle?: Handle;
  initial: Frame;
  frame: Frame;
  delta: Partial<Frame>;
  modifiers: { shift: boolean; alt: boolean; meta: boolean; ctrl: boolean };
  duplicate?: true;
};

type SortableList<T> = {
  id: string;
  items: readonly T[];
  frame?: Frame;
  direction?: 'vertical' | 'horizontal' | 'grid';
  label?: string;
  reversed?: boolean;
};
```

`x` and `y` are the top left corner before the rotation, which turns the frame around its center. `rotation` is in degrees, clockwise. The hooks can give back an equal angle between -180 and 180, such as -90 for 270. `width` and `height` are always numbers. There is no `auto`: for a text box that grows with its text, measure the content when it changes and store the result. `getFrame` and `getId` can return anything you compute, so your items do not need these shapes.

## Browser support

The packages ship ES2022 and are not compiled further: Chrome 92, Edge 92, Firefox 90 and Safari 15.4, or newer. Every change is tested in the current Chromium, Firefox and WebKit. If you support older browsers, let your bundler compile `frameable`, `frameable-core` and `frameable-vue` too.

- Scroll containers, CSS `zoom`, 2D transforms on ancestors, portals, iframes and open shadow roots work.
- 3D transforms with perspective on an ancestor do not. The matrix of a `Surface` is flat.
- Two copies of the package on one page, such as the ESM and the CommonJS build, find each other.

## Versions

The packages follow [semantic versioning](https://semver.org). These only break in a new major version:

- What the packages export, and the options of each hook with their defaults, its results and its transactions.
- The keys, and what each modifier does.
- The attributes, classes and custom properties that this page names.
- The oldest React, Vue and browsers that work.

These can change in any version:

- `frameable-core/internal`, and every attribute, class or custom property that this page does not name, also when a type has it.
- The elements inside `Transformer`, besides those classes.
- The words that a screen reader reads, the text of an error and the last decimals of a number.

A minor version can add a value to a union, such as a new `kind` of transaction or of guide. Leave a `default` in your `switch`, and draw guides with `Guides` or `guideToStyle`, which know every kind. A minor version can also ask for a newer TypeScript. The types work with TypeScript 5.9, 6.0 and 7.1.

## Testing

The hooks work in jsdom. Send them pointer events, and wait for an animation frame before you read a drag that goes on:

```tsx
const box = screen.getByRole('group', { name: 'Card' });
const at = (clientX: number, clientY: number) => ({ pointerId: 1, button: 0, clientX, clientY });

fireEvent.pointerDown(box, at(0, 0));
fireEvent.pointerMove(box, at(40, 20));
await act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
fireEvent.pointerUp(box, at(40, 20));
```

- The release writes the last position at once, so a test that only reads the result does not wait.
- Move the pointer by more than `dragThreshold`, or it is a click.
- Without a layout, a `Surface` measures zero and counts as one screen pixel per unit.

## `frameable-core`

```bash
npm i frameable-core
```

Everything above is built on pure functions with no React and no DOM: `move`, `resize`, `rotate`, `pinch`, `applyBounds`, `avoidFrames`, `constrain`, `hitTest`, `runSnappers`, `alignFrames`, `groupBounds`, `applyToGroup`, `groupSizeLimits`, `selectInMarquee`, `combineSelection`, `zoomAround`, `fitViewport`, `revealViewport`, `visibleFrame`, `toChildSpace`, `skew`, `moveCorner`, `moveItem`, `arrangeFrames`, viewport matrices and style helpers. Use it to build bindings for other frameworks or to precompute layouts on the server.
