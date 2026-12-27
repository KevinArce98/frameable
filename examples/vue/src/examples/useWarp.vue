<script setup lang="ts">
import { CORNERS, Surface, toWarpedStyle, useWarp } from 'frameable-vue';
import type { SurfaceHandle, Warp } from 'frameable-vue';
import { ref } from 'vue';

const frame = { x: 120, y: 120, width: 240, height: 160, rotation: 0 };
const surface = ref<SurfaceHandle | null>(null);
const warp = ref<Warp>({});
const { corners, getCornerProps } = useWarp({
  frame,
  warp,
  onChange: next => (warp.value = next),
  surface,
});
</script>

<template>
  <Surface ref="surface" class="canvas">
    <div class="box" :style="toWarpedStyle(frame, warp)">Pull a corner</div>
    <span
      v-for="(corner, index) in CORNERS"
      :key="corner"
      v-bind="getCornerProps(corner)"
      class="handle handle--corner"
      :style="{ left: `${corners[index]?.x}px`, top: `${corners[index]?.y}px` }"
    />
  </Surface>
</template>
