<script setup lang="ts">
import { Surface, toStyle, useSelection } from 'frameable-vue';
import type { SurfaceHandle } from 'frameable-vue';
import { ref } from 'vue';

const items = [80, 220, 360].map(x => ({
  id: `item-${x}`,
  frame: { x, y: 120, width: 100, height: 100, rotation: 0 },
}));

const surface = ref<SurfaceHandle | null>(null);
const selected = ref<string[]>([]);
const { marquee, getItemProps, getSurfaceProps } = useSelection({
  items,
  selected,
  onChange: ids => (selected.value = ids),
  getFrame: item => item.frame,
  surface,
});
</script>

<template>
  <Surface ref="surface" v-bind="getSurfaceProps()" class="canvas">
    <div
      v-for="item in items"
      :key="item.id"
      v-bind="getItemProps(item)"
      class="box"
      tabindex="0"
      :data-selected="selected.includes(item.id)"
      :style="toStyle(item.frame)"
    />
    <div v-if="marquee" class="marquee" :style="toStyle(marquee)" />
  </Surface>
</template>
