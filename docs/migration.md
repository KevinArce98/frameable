# Migrating

## From 0.4 to 1.0

### A click sends nothing

A press that never passes `dragThreshold` no longer sends `start` and `end`, no longer calls `onChange` with the same frame, and does not turn `isActive` on. This applies to frames, groups, sortable items, warp corners, marquees and pinches.

If you reacted to the press through `start`, use `onPointerDown` on your element:

```tsx
const drag = box.getDragProps();

<div
  {...drag}
  onPointerDown={event => {
    bringToFront(id);
    drag.onPointerDown(event);
  }}
/>;
```

You can remove the checks that dropped empty transactions from your undo history. Only a keyboard mode opened with `Enter` can still end without a change.

### A drag does not click

The browser sends a click after every drag. It used to reach your `onClick`, which then ran as if the user had clicked the frame. Now it is stopped. You can remove the checks that told both apart.

### `frameable` needs `react-dom`

It is a peer dependency now. If your app renders to the browser, you already have it. The hooks use it to paint a frame where the pointer is. Before, React painted it one animation frame later.

### `preventDefault` skips an interaction

A handler of yours that calls `event.preventDefault()` on the press, or on a key, now stops the interaction from starting. It already worked that way in `useSelection` and `useDraw`. If you prevent the default for another reason, stop doing it in the props that you pass to a getter.

### Frames larger than their bounds can move

`constraints.bounds` and `applyBounds` used to pin a frame larger than its bounds to their top left corner. Now it moves for as long as it covers them. Rotated bounds count as the box around them, as in `snapToBounds`. Before, their rotation was ignored.

### Holding a key is one transaction

An arrow, or the keys that rotate, open a transaction when they are pressed and end it when they are released. Before, every repeat was a transaction of its own. `onChange` is still called at once.

In tests, release the key to get the `end`:

```ts
fireEvent.keyDown(element, { key: 'ArrowRight' });
fireEvent.keyUp(element, { key: 'ArrowRight' });
```

### Updates only when something changed

`onChange` and `update` are not sent for an animation frame that leaves the frame, the selection or the warp as it was, for example against `bounds`. Do not use them as a clock.

### Every change of a selection is a transaction

`onTransaction` of `useSelection` now also reports clicks, keys, `selectAll()` and `clear()`. `source` can be `'keyboard'` and `'programmatic'`, not only `'pointer'`. A click on the background that changes nothing is silent.

### Transaction types

- `Transaction` is a union that `kind` narrows. `handle` is typed as `SkewHandle` for `skew`. Code that builds a `Transaction` out of a `Partial<Transaction>` needs a cast.
- `TransactionKind` no longer has `'select'`. For any kind, use `AnyTransaction['kind']`.
- `SnapContext['kind']` is an `Operation`.
- `onGuidesChange` of `Transformer` is not called when it mounts without guides.
- `format` of `useAnnouncer` receives an `AnyTransaction`. Check `kind` before you read `frame`.
- `id` changed its shape. Treat it as opaque text.

### A pinch needs no list of controllers

`usePinch` and `useViewport` find the interaction of each finger by themselves and cancel it. Remove `controller` from your call:

```ts
usePinch({ ...group.getPinchOptions(), surface });
```

Passing it still works, and is only needed to stop gestures of your own.

- `useViewport` no longer dispatches a `pointercancel` event on the elements under the fingers when it takes over. If you listened for it, use `panState`.
- A drag that the pinch cannot continue, such as the one of another frame, goes back to where it started.

### `getItemProps` of `useSelection` takes the item

As in `useSortable`, pass the item instead of its id: `sel.getItemProps(item)`. `UseSelectionResult` needs the type of the items: `UseSelectionResult<Item>`.

### Sortable items are list items

`getItemProps` of `useSortable` returns the role `listitem` instead of `group`, and an `id`. A list item needs a list: spread the new `getListProps(list.id)` on the box of each list, or put the items inside a `<ul>`. If you set your own `id` on the items, pass it to the getter and leave `getListProps` out.

### Prop getters merge your props

Every getter of the React hooks takes your props as its last argument: `box.getDragProps({ style, onPointerDown })`. Your `role`, `tabIndex` and `aria-*` now win in `getSurfaceProps`, `getItemProps` and `getDrawProps` too.

### `snapToGrid` snaps edges, not sizes

A resize puts the dragged edge on a line of the grid. Before, it rounded the width and the height, so a frame that started off the grid stayed off it. A turned frame still snaps its size. To move the lines, pass `snapToGrid(8, { origin: { x: 4, y: 4 } })`.

Put the grid first in your list of snappers. The ones after it measure from the frame under the pointer, and can take it off the grid when something is close:

```ts
const snap = [snapToGrid(8), snapToFrames(otherFrames)];
```

A snapper of yours that measures a distance should do it from `ctx.unsnapped`, if there is one, and not from the frame it receives.

### Sorting swaps half way

An item takes the place of a neighbor when its center is half way to it. With items of different sizes, a tall one used to jump over a short one as soon as they touched. `sortPositionAt` returns the same positions.

### `distributeFrames` keeps the frame that ends last

When a long frame starts early and reaches past the others, it is the one that stays in place at the far end. Before, the last one to start did, and the row changed its length.

### A disabled frame lets the press through

A press on a disabled frame reaches what is under it: a marquee can start there, and a click selects the item that it covers, or clears the selection when it covers none. `Transformer` hides its handles while it is disabled.

### Changes of a warp from code

`useWarp` returns `transform(changes)` and `reset()`. Their transactions have no `corner`, so `corner` is optional in `WarpTransaction`.

### `cancel()` restores the frame

`cancel()` of `useFrame` and `useGroup` does what `Escape` does in every case. While a frame was gliding, it used to stop it where it was and send `end`. A press anywhere and `disabled` still do that.

### The kind of a keyboard transaction

The `end` of a transaction opened with `Enter` has the `kind` of the whole change: `resize` if the size changed, `rotate` if only the angle and the position did. It used to have the one of the last key.

### `zoomTo` and `rotationFromPointer` take options

```ts
view.zoomTo(2, { point: { x: 300, y: 140 }, duration: 200 });
```

The point came before the options. `rotationFromPointer(initial, start, current, { step, bounds })` took its last two one by one, and has `obstacles` now.

### Attributes

- `data-frameable-ignore` counts also when you pass your own `interactiveSelector`, and for a pinch.
- `Transformer` has `data-frameable-active` instead of `data-active` while it changes the frame.

### The canvas takes the arrow keys

With `useViewport`, the arrows pan while the focus is on the `Surface` itself, and not on something inside it. `shortcuts: false` turns them off, together with the keys that zoom. A press on the canvas stops an animated `fit`, `zoomTo` or `reveal`.

### `Surface` is found by itself

A hook that you call above every `Surface` looks for the one around the element at each press, and works without the `surface` option. The exception is `useViewport`, which has no press to start from. Nothing changes for a hook that you call inside a `Surface`: it uses that one, unless you pass [another](./api.md#surface).

### Exports

`frameable` and `frameable-vue` list what they export from `frameable-core` one by one. These functions are gone from the three packages:

- `HANDLE_DIRECTION`, `applyToVector`, `frameContains`, `framesIntersect`, `invert` and `rotatePoint`, which no document mentioned.
- `apply`, `framesEqual`, `identity`, `rotateVector`, `rotationMatrix`, `satisfiesConstraints`, `scaling`, `sharedRotation`, `toggleSelection` and `translation`, which moved to `frameable-core/internal`. That entry can change in any release. Instead of `apply(matrix, point)`, use `surfaceToScreen(point, matrix)`.
