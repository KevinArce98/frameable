<script setup lang="ts">
import { Guides, Surface, snapToFrames, snapToSizes, toStyle, useFrame } from 'frameable-vue';
import { mergeProps, ref } from 'vue';
import type { SurfaceHandle } from 'frameable-vue';

const other = { x: 360, y: 200, width: 120, height: 120, rotation: 0 };
const surface = ref<SurfaceHandle | null>(null);
const frame = ref({ x: 80, y: 120, width: 200, height: 120, rotation: 0 });

const { guides, getDragProps, getHandleProps, getKeyboardProps, getRotateProps } = useFrame({
  frame,
  onChange: next => (frame.value = next),
  constraints: { minWidth: 40, minHeight: 40 },
  snap: [snapToSizes([other]), snapToFrames([other])],
  label: 'Box',
  surface,
});
</script>

<template>
  <Surface ref="surface" class="canvas">
    <div class="box" :style="toStyle(other)" />
    <div
      v-bind="mergeProps(getDragProps(), getKeyboardProps())"
      class="box"
      :style="toStyle(frame)"
    >
      <span v-bind="getHandleProps('se')" class="handle handle--resize" />
      <span v-bind="getRotateProps()" class="handle handle--rotate" />
    </div>
    <Guides :guides="guides" />
  </Surface>
</template>
