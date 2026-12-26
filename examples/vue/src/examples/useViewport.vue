<script setup lang="ts">
import { Surface, Transformer, useViewport } from 'frameable-vue';
import type { SurfaceHandle } from 'frameable-vue';
import { ref } from 'vue';

const surface = ref<SurfaceHandle | null>(null);
const viewport = ref({ zoom: 1, pan: { x: 0, y: 0 } });
const frame = ref({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });
const { fit, reveal, zoomTo } = useViewport({
  viewport,
  onChange: next => (viewport.value = next),
  panOnDrag: 'background',
  surface,
});
</script>

<template>
  <div class="toolbar">
    <button @click="zoomTo(1, undefined, { duration: 200 })">100%</button>
    <button @click="fit(frame, { padding: 48, duration: 200 })">Fit</button>
    <button @click="reveal(frame, { padding: 48, duration: 200 })">Reveal</button>
    {{ Math.round(viewport.zoom * 100) }}%
  </div>
  <Surface ref="surface" :viewport="viewport" class="canvas">
    <div
      :style="{
        transform: `translate(${viewport.pan.x}px, ${viewport.pan.y}px) scale(${viewport.zoom})`,
        transformOrigin: '0 0',
      }"
    >
      <Transformer v-model:frame="frame" :zoom="viewport.zoom" />
    </div>
  </Surface>
</template>
