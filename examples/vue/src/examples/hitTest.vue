<script setup lang="ts">
import { Surface, hitTest, screenToSurface, toStyle } from 'frameable-vue';
import type { SurfaceHandle } from 'frameable-vue';
import { ref } from 'vue';

const items = [
  { id: 'Back', frame: { x: 80, y: 80, width: 240, height: 160, rotation: 0 } },
  { id: 'Middle', frame: { x: 200, y: 160, width: 240, height: 160, rotation: 20 } },
  { id: 'Front', frame: { x: 320, y: 100, width: 160, height: 160, rotation: 45 } },
];
const surface = ref<SurfaceHandle | null>(null);
const hits = ref<string[]>([]);

const findHits = ({ clientX, clientY }: PointerEvent) => {
  if (!surface.value) return;
  const point = screenToSurface({ x: clientX, y: clientY }, surface.value.getMatrix());
  hits.value = hitTest(items, point, item => item.frame).map(({ id }) => id);
};
</script>

<template>
  <Surface ref="surface" class="canvas" @pointermove="findHits">
    <div
      v-for="{ id, frame } in items"
      :key="id"
      class="box"
      :data-selected="hits.includes(id)"
      :style="toStyle(frame)"
    />
    <output class="toolbar">{{ hits.join(' over ') || 'Nothing here' }}</output>
  </Surface>
</template>
