<div align="center">

<p>
  <a href="https://kevinarce98.github.io/frameable/">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/hero-vue-still.svg" />
      <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/hero-vue.svg" alt="The frameable-vue wordmark inside a selection frame. A cursor resizes it, rotates it and drags it back until it snaps to the center, while the x, y, width, height and rotation below it update." width="100%" />
    </picture>
  </a>
</p>

**Drag, resize, rotate, snap and select on a 2D canvas.**<br />
Headless Vue 3 composables that stay correct under any zoom.

[![npm version](https://img.shields.io/npm/v/frameable-vue?label=npm&color=2454ff&labelColor=0b1020)](https://www.npmjs.com/package/frameable-vue)
[![CI](https://img.shields.io/github/actions/workflow/status/KevinArce98/frameable/ci.yml?branch=develop&label=CI&labelColor=0b1020)](https://github.com/KevinArce98/frameable/actions/workflows/ci.yml)
[![42.1 kB min+gzip](https://img.shields.io/badge/min%2Bgzip-42.1%20kB-2454ff?labelColor=0b1020)](#you-own-the-geometry-frameable-owns-the-math)
[![types included](https://img.shields.io/npm/types/frameable-vue?color=2454ff&labelColor=0b1020)](https://www.npmjs.com/package/frameable-vue)
[![MIT license](https://img.shields.io/npm/l/frameable-vue?color=2454ff&labelColor=0b1020)](https://github.com/KevinArce98/frameable/blob/main/LICENSE)

[**Live demo**](https://kevinarce98.github.io/frameable/) &nbsp;&nbsp; [**API reference**](https://github.com/KevinArce98/frameable/blob/main/docs/api.md) &nbsp;&nbsp; [**React**](https://www.npmjs.com/package/frameable) &nbsp;&nbsp; [**Core math**](https://www.npmjs.com/package/frameable-core)

</div>

## You own the geometry. Frameable owns the math.

A frame is five numbers in your state: `x`, `y`, `width`, `height` and `rotation`. Frameable turns pointer, touch and keyboard input into the next five numbers and hands them to you. Keep them in a `ref`, Pinia, Yjs or a database row.

The banner above is that idea at work. It is not a screen recording: [a script](https://github.com/KevinArce98/frameable/blob/main/scripts/brand/hero.mjs) calls `resize`, `rotationFromPointer` and `snapToBounds` from `frameable-core` and draws the frames they return.

```bash
npm i frameable-vue
```

Needs Vue 3.3 or newer, and [Chrome 92, Firefox 90 or Safari 15.4](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#browser-support). The whole package is 42.1 kB min+gzip, with `frameable-core` and without Vue. For React, install [`frameable`](https://www.npmjs.com/package/frameable).

## Quick start

Handles, outline and rotation in one component:

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { Surface, Transformer } from 'frameable-vue';
import 'frameable-vue/transformer.css';

const frame = ref({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });
</script>

<template>
  <Surface style="position: absolute; inset: 0">
    <Transformer v-model:frame="frame">Drag me</Transformer>
  </Surface>
</template>
```

Or keep your own markup and bind the props where you want them:

```vue
<script setup lang="ts">
import { toStyle, useFrame, type Frame } from 'frameable-vue';

const props = defineProps<{ frame: Frame }>();
const emit = defineEmits<{ 'update:frame': [frame: Frame] }>();

const { getDragProps, getHandleProps, getKeyboardProps, getRotateProps } = useFrame({
  frame: () => props.frame,
  onChange: next => emit('update:frame', next),
  constraints: { minWidth: 40, minHeight: 40 },
});
</script>

<template>
  <div v-bind="{ ...getKeyboardProps(), ...getDragProps() }" class="box" :style="toStyle(frame)">
    <span v-bind="getHandleProps('se')" class="resize-handle" />
    <span v-bind="getRotateProps()" class="rotate-handle" />
  </div>
</template>
```

Save it as `Box.vue` and render `<Box v-model:frame="frame" />` inside a `Surface`. The class names are yours: `useFrame` ships no CSS.

## The zoom bug, fixed once

Pointer events arrive in screen pixels. Your `x` is in canvas units. Add one to the other on a canvas at 200% and the box runs twice as far as the pointer.

<p>
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/zoom-still.svg" />
    <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/zoom.svg" alt="The same drag on two canvases at 200%. On the left the pointer delta is added to x: the pointer travels 154 px and the box 309 px. On the right, with frameable, both travel 154 px." width="100%" />
  </picture>
</p>

`Surface` does that conversion in one place. Pass it your viewport, or pass nothing and it measures itself, including CSS `zoom`, `scale()` and `rotate()` on any ancestor.

```vue
<Surface :viewport="{ zoom, pan }"><slot /></Surface>
```

[`useViewport`](#useviewport) adds the wheel, trackpad and touch pinch, panning with space or one finger, zoom to fit, and panning when a drag reaches the edge. In a native scroll container, a drag that reaches the edge scrolls it.

## Everything a canvas editor needs

| You want to                                            | Use                                                                                                                                       |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Move, resize and rotate an element                     | [`useFrame`](#useframe)                                                                                                                   |
| Get handles that are already drawn                     | [`Transformer`](#transformer)                                                                                                             |
| Select with a marquee, `Shift` + click or the keyboard | [`useSelection`](#useselection)                                                                                                           |
| Transform many elements as one                         | [`useGroup`](#usegroup)                                                                                                                   |
| Draw a new element by dragging                         | [`useDraw`](#usedraw)                                                                                                                     |
| Drag a copy with `Alt`                                 | [`onDuplicate`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#duplicating)                                               |
| Keep elements from overlapping                         | [`obstacles`, `avoidFrames`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#constraints)                                  |
| Put an element inside another one                      | [Nested `Surface`, `toChildSpace`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#nested-frames)                          |
| Skew an element                                        | [`getSkewProps`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#skew)                                                     |
| Move the four corners of an element                    | [`useWarp`](#usewarp)                                                                                                                     |
| Let a thrown element or canvas slow down and stop      | [`inertia`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#inertia)                                                       |
| Reorder lists and move items between them              | [`useSortable`](#usesortable)                                                                                                             |
| Snap to a grid, other frames, a container, equal gaps  | [`snapToGrid`, `snapToFrames`, `snapToBounds`, `snapToSpacing`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#snapping)  |
| Snap to guide lines, or to the angle or size of others | [`snapToLines`, `snapToRotation`, `snapToSizes`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#snapping)                 |
| Draw the alignment guides                              | [`Guides`](#guides)                                                                                                                       |
| Align and distribute a selection                       | [`group.arrange`, `alignFrames`, `distributeFrames`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#align-and-distribute) |
| Zoom, pan and fit the canvas                           | [`useViewport`](#useviewport)                                                                                                             |
| Scroll a page over elements that a finger can move     | [`pressDelay`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#touch)                                                      |
| Scale and rotate with two fingers                      | [`usePinch`](#usepinch)                                                                                                                   |
| Undo and redo                                          | [`useHistory`](#usehistory)                                                                                                               |
| Find the elements under a point                        | [`hitTest`](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#hit-testing)                                                   |
| Read changes to a screen reader                        | [`useAnnouncer`](#useannouncer)                                                                                                           |
| Compute layouts on a server or in another framework    | [`frameable-core`](https://www.npmjs.com/package/frameable-core), pure functions with no DOM and no dependencies                          |

<p>
  <a href="https://kevinarce98.github.io/frameable/">
    <img src="https://raw.githubusercontent.com/KevinArce98/frameable/main/assets/demo.png" alt="The frameable demo: a rotated image is being dragged on an artboard, and two red guides show what it snapped to. A note below it is warped in perspective, a board with sortable lists is next to the artboard, and a side panel has the options and the frame of the image." width="100%" />
  </a>
</p>

The [live demo](https://kevinarce98.github.io/frameable/) puts all of it on one canvas. It is built with the React package, which runs the same interaction code. Its source is in [`examples/demo`](https://github.com/KevinArce98/frameable/tree/main/examples/demo). [`examples/vue`](https://github.com/KevinArce98/frameable/tree/main/examples/vue) has the smallest working example of each composable, one file per composable.

## Made to be built on

**Snapping is a function.** It receives the candidate frame and returns a better one, with the guides to draw. Combine the built-in snappers or write your own:

```ts
const snapToBaseline: Snapper = (candidate, ctx) => {
  if (ctx.kind !== 'move') return null;
  const y = Math.round(candidate.y / 4) * 4;
  return { frame: { ...candidate, y }, guides: [{ axis: 'y', position: y }] };
};

useFrame({
  frame,
  onChange,
  snap: computed(() => [snapToFrames(others.value), snapToBaseline]),
});
```

**Undo has one place to live.** Every interaction is a transaction that knows the frame before and after it, and so is every change you make with `transform` or `arrange`. [`useHistory`](#usehistory) turns them into steps:

```ts
const history = useHistory({ value: frame, onChange });
useFrame({ frame, onChange, onTransaction: history.onTransaction });

history.undo();
```

**The keyboard works.** Arrows move, `Alt` + arrows resize, `Cmd` or `Ctrl` + `[` `]` rotate, `Escape` restores the frame, `Space` selects. `Shift` and `Alt` do what they do in Figma, and holding `Cmd` or `Ctrl` turns snapping off. [All keys and modifiers](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#keyboard).

**Inputs stay inputs.** Pressing a text field, a button or a link inside a frame does not start a drag.

## What is different in Vue

The composables run the same interaction code as the hooks of [`frameable`](https://www.npmjs.com/package/frameable) for React, so the [API reference](https://github.com/KevinArce98/frameable/blob/main/docs/api.md) for options, constraints, modifiers, keys and snapping applies here too. This section covers what changes.

### Rules for every composable

- **Options** accept a plain value, a ref or a getter, and the latest value is always used: `disabled: () => props.locked`. Callbacks, `getFrame`, `getId`, `canDrop`, `canStart` and `controller` are plain values. `snap` takes a value or a ref, not a getter, because a snapper is itself a function: use `computed(() => snapToFrames(others.value))`.
- **Results** are computed refs. Destructure them so templates unwrap them, or read `.value`.
- **`surface`** is the template ref of `Surface`. A composable called above every `Surface` finds the one around the element at each press, so there only `useViewport` needs it.
- **Prop getters** return an object for `v-bind`. Call them in the template. An element takes a single `v-bind` object, so combine getters with a spread. When two getters listen to the same event, use `mergeProps` from Vue, which keeps both listeners. Put `getDrawProps()` and `getPinchProps()` before `getSurfaceProps()`, so that they take a press before the selection does.
- **Your own listeners** go next to `v-bind` and both run. To skip an interaction, write your listener before `v-bind` and call `event.preventDefault()` in it.
- **Styles** need units in Vue, so `toStyle`, `toWarpedStyle` and `guideToStyle` from this package return pixel strings. `frameable-core` returns numbers. Everything else in `frameable-core` is re-exported unchanged.
- **Clean up** is automatic. Unmounting, stopping the effect scope or deactivating a `KeepAlive` child cancels a live interaction and restores the initial frame. A frame that is already gliding by [inertia](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#inertia), or that a held key moved, stays where it is.

### `useFrame`

Same options as in React. Returns `{ frame, isActive, transaction, guides, operations, transform, cancel, getDragProps, getHandleProps, getRotateProps, getSkewProps, getKeyboardProps }`.

`keyboardSteps` and `inertia` take a ref or a getter. `onDuplicate` is a plain callback, and passing it is what turns `Alt` + drag into a copy.

Frames may be replaced or mutated in place. `onChange: next => Object.assign(item.frame, next)` works with a reactive store.

### `Surface` and `useSurface`

```vue
<Surface ref="surface" :viewport="{ zoom, pan }">...</Surface>
```

The template ref is the handle to pass as `surface`. It has `getMatrix()`, `element()`, `invalidate()` and `subscribe()`. Call `invalidate()` after you move the surface in a way that neither `viewport` nor a scroll event reports. `useSurface()` returns the handle of the closest `Surface`. `:auto-scroll="false"` turns off scrolling at the edges of a scroll container, and `:auto-scroll="{ margin, speed }"` changes it.

To put frames [inside another frame](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#nested-frames), render the parent as a `Surface`: `<Surface v-bind="getDragProps()" :style="toStyle(parent)">`.

### `useViewport`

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

Same options and inputs as in React. Every option except `onChange` takes a ref or a getter. Returns `{ panState, zoomTo, fit, reveal, cancel }`, where `panState` is a ref.

### `useSelection`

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
    <div v-for="item in items" :key="item.id" v-bind="getItemProps(item)" />
    <div v-if="marquee" :style="toStyle(marquee)" />
  </Surface>
</template>
```

`getSurfaceProps()` and `getItemProps(item)` take no props to compose, unlike in React. Put your listeners on the element. `selectAll()` and `clear()` change the selection from code. With `additive`, a ref or a getter, every tap adds an item or takes it out.

### `useGroup`

```ts
const group = useGroup({
  items: () => items.value.filter(item => selected.value.includes(item.id)),
  getFrame: item => item.frame,
  onChange: updates => updateMany(updates),
  surface,
});
```

`group.frame` is `null` for an empty selection. `group.arrange(frames => alignFrames(frames, 'left'))` changes its members in one transaction. `memberConstraints` limits the size of each member.

To drag the group from its members, bind `group.getDragProps()` on every item, not only on the selected ones. Vue ignores a listener that is added while its event is being dispatched, so an item that gets the listeners when it becomes selected needs a second press to be dragged.

```vue
<div
  v-for="item in items"
  :key="item.id"
  v-bind="mergeProps(getItemProps(item), group.getDragProps())"
/>
```

### `useDraw`

```vue
<script setup lang="ts">
const { frame: drawn, getDrawProps } = useDraw({
  disabled: () => tool.value !== 'rectangle',
  onDraw: frame => addItem(frame),
  surface,
});
</script>

<template>
  <Surface ref="surface" v-bind="mergeProps(getDrawProps(), getSurfaceProps())">
    <div v-if="drawn" class="preview" :style="toStyle(drawn)" />
  </Surface>
</template>
```

Same options as in React. Returns `{ isActive, frame, guides, cancel, getDrawProps }`, where the first three are refs. With `defaultSize`, a click draws a frame of that size. With `sizeThreshold`, a drawing with a shorter side is dropped.

### `Transformer`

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

### `useWarp`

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

`transform(changes)` moves the corners that you pass from code, and `reset()` takes the shape back to its frame.

### `useSortable`

```vue
<script setup lang="ts">
const { activeId, draggedFrame, getItemProps } = useSortable({
  lists,
  getFrame: item => frames.value.get(item.id)!,
  onChange: next => (lists.value = next),
  surface,
});
const frameOf = (item: Item) =>
  (activeId.value === item.id && draggedFrame.value) || frames.value.get(item.id)!;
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

Same options as in React. `lists`, `dragThreshold`, `pressDelay`, `disabled` and `interactiveSelector` take refs or getters. `getFrame`, `getId`, `getLabel` and `canDrop` are plain functions.

### `usePinch`

```ts
const pinch = usePinch({ frame, onChange, surface });
```

When the second finger lands, whatever the first one was doing is cancelled, without connecting anything. For a selection, `useGroup` provides the options:

```ts
const pinch = usePinch({
  ...group.getPinchOptions(),
  surface,
});
```

Call `getPinchOptions()` once in `setup`. Its `frame` and `disabled` are refs, so they stay current. `onChange` and `onTransaction` of the group receive the pinch, with its `members`.

`useSelection` listens to the same events, so merge the props: `v-bind="mergeProps(pinch.getPinchProps(), getSurfaceProps())"`.

To snap, pass `snap`, a value or a ref. The alignment lines are in `pinch.guides`. `canStart` leaves the fingers to the canvas when they are not on the frame, and `rotationThreshold` ignores a small turn.

### `useHistory`

```vue
<script setup lang="ts">
const { canUndo, canRedo, undo, redo, record, onTransaction } = useHistory({
  value: items,
  onChange: next => (items.value = next),
});
</script>

<template>
  <button :disabled="!canUndo" @click="undo">Undo</button>
  <button :disabled="!canRedo" @click="redo">Redo</button>
</template>
```

Pass `onTransaction` to the other composables. A step keeps the value itself, not a copy, so replace your items instead of mutating them. If you mutate them in place, pass a getter that copies them: `value: () => items.value.map(item => ({ ...item }))`.

### `useAnnouncer`

```vue
<script setup lang="ts">
const { announce, getLiveRegionProps, onTransaction } = useAnnouncer();
</script>

<template>
  <div v-bind="getLiveRegionProps()" />
</template>
```

Pass `onTransaction` to the other composables. The text of the region is part of the props, so the element has no content of its own.

### `Guides`

```vue
<Guides :guides="guides" :zoom="zoom" />
```

Renders one element per guide and no wrapper. `class`, `style` and other attributes go on every guide. `:format-length` changes the text of the lengths.

## Where it is going

`1.0` adds undo and redo, hit testing, obstacles, nested frames, press and hold on touch screens, panning with one finger, a canvas that glides, snapping to equal sizes and snapping while you pinch. From `1.0` on the API is stable: a breaking change needs a new major version, and [the reference](https://github.com/KevinArce98/frameable/blob/main/docs/api.md#versions) says what counts as one. The [changelog](https://github.com/KevinArce98/frameable/blob/main/CHANGELOG.md) lists what each release changed. The [migration guide](https://github.com/KevinArce98/frameable/blob/main/docs/migration.md) says what to change in code written for `0.4`.

The design started from the open issues of `react-moveable`, `react-rnd` and `@use-gesture/react`. Most of them are about five things: sizes and angles that drift, a parent that is zoomed or turned, groups, snapping, and inputs inside the element. They share one cause: the library reads the geometry from the DOM and writes styles back. Here the geometry stays in your state.

## Contributing

Issues and pull requests are welcome. The [contributing guide](https://github.com/KevinArce98/frameable/blob/main/CONTRIBUTING.md) explains how to set up the project, test it and send a change. To report a vulnerability, read the [security policy](https://github.com/KevinArce98/frameable/blob/main/SECURITY.md).

## License

[MIT](https://github.com/KevinArce98/frameable/blob/main/LICENSE) © [Kevin Arias](https://github.com/KevinArce98)
