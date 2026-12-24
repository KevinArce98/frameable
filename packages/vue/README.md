<div align="center">

<a href="https://kevinarce98.github.io/frameable/">
  <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/logo.svg" alt="frameable" width="88" />
</a>

# frameable-vue

**Drag, resize, rotate, snap and select on a 2D canvas with Vue 3.**<br />
Headless composables that stay correct under any zoom.

[**Live demo**](https://kevinarce98.github.io/frameable/) &nbsp;&nbsp; [**API reference**](https://github.com/KevinArce98/frameable/blob/main/docs/api.md) &nbsp;&nbsp; [**React**](https://github.com/KevinArce98/frameable/tree/main/packages/react) &nbsp;&nbsp; [**Core math**](https://github.com/KevinArce98/frameable/tree/main/packages/core)

</div>

**You own the geometry. Frameable owns the math.** Pointer and keyboard input become changes to a plain `Frame` object that lives in your state. These bindings run the same interaction code as [`frameable`](https://github.com/KevinArce98/frameable/tree/main/packages/react) for React, so the [API reference](https://github.com/KevinArce98/frameable/blob/main/docs/api.md) for constraints, modifiers, keys and snapping applies here too. This page covers what is different in Vue.

```bash
npm i frameable-vue
```

Needs Vue 3.3 or newer.

## Quick start

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { Surface, toStyle, useFrame } from 'frameable-vue';
import type { Frame, SurfaceHandle } from 'frameable-vue';

const surface = ref<SurfaceHandle | null>(null);
const frame = ref<Frame>({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });

const { getDragProps, getHandleProps, getKeyboardProps, getRotateProps } = useFrame({
  frame,
  surface,
  onChange: next => (frame.value = next),
  constraints: { minWidth: 40, minHeight: 40 },
});
</script>

<template>
  <Surface ref="surface" style="position: absolute; inset: 0">
    <div v-bind="{ ...getKeyboardProps(), ...getDragProps() }" :style="toStyle(frame)">
      <span v-bind="getHandleProps('se')" class="handle" />
      <span v-bind="getRotateProps()" class="rotate" />
    </div>
  </Surface>
</template>
```

`surface` is only needed because `useFrame` is called in the component that renders `Surface`. A composable called in a child of `Surface` finds it by itself.

## Rules for every composable

- **Options** accept a plain value, a ref or a getter, and the latest value is always used: `disabled: () => props.locked`. Callbacks, `getFrame`, `getId` and `controller` are plain values. `snap` takes a value or a ref, not a getter, because a snapper is itself a function: use `computed(() => snapToFrames(others.value))`.
- **Results** are computed refs. Destructure them so templates unwrap them, or read `.value`.
- **Prop getters** return an object for `v-bind`. Call them in the template. An element takes a single `v-bind` object, so combine getters with a spread. When two getters listen to the same event, use `mergeProps` from Vue, which keeps both listeners.
- **Your own listeners** go next to `v-bind` and both run. To skip an interaction, write your listener before `v-bind` and call `event.preventDefault()` in it.
- **Styles** need units in Vue, so `toStyle`, `toWarpedStyle` and `guideToStyle` from this package return pixel strings. `frameable-core` returns numbers. Everything else in `frameable-core` is re-exported unchanged.
- **Clean up** is automatic. Unmounting, stopping the effect scope or deactivating a `KeepAlive` child cancels a live interaction and restores the initial frame. A frame that is already gliding by [inertia](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#inertia) stays where it is.

## `useFrame`

Same options as in React. Returns `{ frame, isActive, transaction, guides, operations, transform, cancel, getDragProps, getHandleProps, getRotateProps, getSkewProps, getKeyboardProps }`.

`keyboardSteps` and `inertia` take a ref or a getter. `onDuplicate` is a plain callback, and passing it is what turns `Alt` + drag into a copy.

Frames may be replaced or mutated in place. `onChange: next => Object.assign(item.frame, next)` works with a reactive store.

## `Surface` and `useSurface`

```vue
<Surface ref="surface" :viewport="{ zoom, pan }">...</Surface>
```

The template ref is the handle to pass as `surface`. It has `getMatrix()`, `element()`, `invalidate()` and `subscribe()`. Call `invalidate()` after you move the surface in a way that neither `viewport` nor a scroll event reports. `useSurface()` returns the handle of the closest `Surface`. `:auto-scroll="false"` turns off scrolling at the edges of a scroll container.

## `useViewport`

```ts
const surface = ref<SurfaceHandle | null>(null);
const viewport = ref({ zoom: 1, pan: { x: 0, y: 0 } });
const view = useViewport({
  viewport,
  onChange: next => {
    viewport.value = next;
  },
  surface,
});
```

Same options and inputs as in React. `minZoom`, `maxZoom`, `autoPan`, `bounds`, `touch`, `shortcuts` and `disabled` take refs or getters. Returns `{ panState, zoomTo, fit, cancel }`, where `panState` is a ref.

## `useSelection`

```vue
<script setup lang="ts">
const { marquee, getItemProps, getSurfaceProps } = useSelection({
  items,
  selected,
  surface,
  getFrame: item => item.frame,
  onChange: ids => (selected.value = ids),
});
</script>

<template>
  <Surface ref="surface" v-bind="getSurfaceProps()">
    <div v-for="item in items" :key="item.id" v-bind="getItemProps(item.id)" />
    <div v-if="marquee" :style="toStyle(marquee)" />
  </Surface>
</template>
```

`getSurfaceProps()` and `getItemProps(id)` take no props to compose, unlike in React. Put your listeners on the element. `selectAll()` and `clear()` change the selection from code.

## `useGroup`

```ts
const group = useGroup({
  items: () => items.value.filter(item => selected.value.includes(item.id)),
  getFrame: item => item.frame,
  onChange: updates => updateMany(updates),
  surface,
});
```

`group.frame` is `null` for an empty selection. `group.arrange(frames => alignFrames(frames, 'left'))` changes its members in one transaction.

To drag the group from its members, bind `group.getDragProps()` on every item, not only on the selected ones. Vue ignores a listener that is added while its event is being dispatched, so an item that gets the listeners when it becomes selected needs a second press to be dragged.

```vue
<div
  v-for="item in items"
  :key="item.id"
  v-bind="mergeProps(getItemProps(item.id), group.getDragProps())"
/>
```

## `useDraw`

```vue
<script setup lang="ts">
const { frame: drawn, getDrawProps } = useDraw({
  disabled: () => tool.value !== 'rectangle',
  onDraw: frame => addItem(frame),
  surface,
});
</script>

<template>
  <Surface ref="surface" v-bind="mergeProps(getSurfaceProps(), getDrawProps())">
    <div v-if="drawn" class="preview" :style="toStyle(drawn)" />
  </Surface>
</template>
```

Same options as in React. Returns `{ frame, guides, cancel, getDrawProps }`, where `frame` and `guides` are refs.

## `Transformer`

```vue
<script setup lang="ts">
import 'frameable-vue/transformer.css';
</script>

<template>
  <Transformer v-model:frame="frame" :zoom="zoom" @transaction="record" @guides-change="draw" />
  <Transformer v-bind="group.getTransformerProps()" :draggable="false" :zoom="zoom" />
</template>
```

The callbacks of React are events here: `update:frame`, `transaction` and `guidesChange`. `@duplicate` turns on `Alt` + drag to copy. With the props of a group, use the callbacks of `useGroup` instead. The default slot replaces `children`.

## `useWarp`

```vue
<script setup lang="ts">
const warp = ref<Warp>({});
const { corners, getCornerProps } = useWarp({
  frame,
  warp,
  surface,
  onChange: next => (warp.value = next),
});
</script>

<template>
  <div :style="toWarpedStyle(frame, warp)" />
  <span
    v-for="(corner, index) in CORNERS"
    :key="corner"
    v-bind="getCornerProps(corner)"
    class="corner"
    :style="{ left: `${corners[index].x}px`, top: `${corners[index].y}px` }"
  />
</template>
```

## `useSortable`

```vue
<script setup lang="ts">
const { activeId, draggedFrame, getItemProps } = useSortable({
  lists,
  getFrame: item => frames.value.get(item.id)!,
  onChange: next => (lists.value = next),
  surface,
});
const frameOf = item =>
  (activeId.value === item.id && draggedFrame.value) || frames.value.get(item.id);
</script>

<template>
  <template v-for="list in lists" :key="list.id">
    <div
      v-for="item in list.items"
      :key="item.id"
      v-bind="getItemProps(item)"
      :style="toStyle(frameOf(item))"
    />
  </template>
</template>
```

Same options as in React. `lists`, `dragThreshold`, `disabled` and `interactiveSelector` take refs or getters. `getFrame`, `getId` and `getLabel` are plain functions.

## `usePinch`

```ts
const pinch = usePinch({ frame, onChange, surface, controller: [box, selection] });
```

`controller` takes the results of the composables that react to the first finger. For a selection, `useGroup` provides everything else:

```ts
const pinch = usePinch({
  ...group.getPinchOptions(),
  controller: [group, selection],
  surface,
});
```

Call `getPinchOptions()` once in `setup`. Its `frame` and `disabled` are refs, so they stay current. `onChange` and `onTransaction` of the group receive the pinch, with its `members`.

`useSelection` listens to the same events, so merge the props: `v-bind="mergeProps(getSurfaceProps(), pinch.getPinchProps())"`.

## `useAnnouncer`

```vue
<script setup lang="ts">
const { announce, getLiveRegionProps, onTransaction } = useAnnouncer();
</script>

<template>
  <div v-bind="getLiveRegionProps()" />
</template>
```

Pass `onTransaction` to the other composables. The text of the region is part of the props, so the element has no content of its own.

## `Guides`

```vue
<Guides :guides="guides" :zoom="zoom" />
```

Renders one element per guide and no wrapper. `class`, `style` and other attributes go on every guide.

## License

MIT
