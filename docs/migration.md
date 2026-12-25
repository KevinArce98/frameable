# Migrating

## From 0.4 to 0.5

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

### Exports

`frameable` and `frameable-vue` list what they export from `frameable-core` one by one. These functions are gone from the three packages:

- `HANDLE_DIRECTION`, `applyToVector`, `frameContains`, `framesIntersect`, `invert` and `rotatePoint`, which no document mentioned.
- `framesEqual`, `rotateVector`, `rotationMatrix`, `satisfiesConstraints`, `sharedRotation`, `surfaceToScreen`, `toggleSelection` and `translation`, which moved to `frameable-core/internal`. That entry can change in any release.
