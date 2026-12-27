<script setup lang="ts">
import { Guides, Surface, snapToFrames, toStyle, usePinch } from 'frameable-vue';
import type { SurfaceHandle } from 'frameable-vue';
import { ref } from 'vue';

const other = { x: 40, y: 420, width: 120, height: 120, rotation: 0 };
const surface = ref<SurfaceHandle | null>(null);
const frame = ref({ x: 80, y: 120, width: 200, height: 140, rotation: 0 });
const { guides, getPinchProps } = usePinch({
  frame,
  onChange: next => (frame.value = next),
  snap: snapToFrames([other]),
  surface,
});
</script>

<template>
  <Surface ref="surface" v-bind="getPinchProps()" class="canvas">
    <div class="box" :style="toStyle(other)" />
    <div class="box" :style="toStyle(frame)">Use two fingers</div>
    <Guides :guides="guides" />
  </Surface>
</template>
