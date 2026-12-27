<script setup lang="ts">
import { Surface, Transformer, alignFrames, toStyle, useGroup, useSelection } from 'frameable-vue';
import type { GroupUpdate, SurfaceHandle } from 'frameable-vue';
import { computed, mergeProps, ref } from 'vue';

const surface = ref<SurfaceHandle | null>(null);
const selected = ref(['a', 'b']);
const items = ref([
  { id: 'a', frame: { x: 80, y: 80, width: 120, height: 80, rotation: 0 } },
  { id: 'b', frame: { x: 260, y: 140, width: 100, height: 100, rotation: 0 } },
  { id: 'c', frame: { x: 120, y: 280, width: 160, height: 60, rotation: 0 } },
]);

const update = (updates: GroupUpdate[]) => {
  items.value = items.value.map(item => ({
    ...item,
    ...updates.find(({ id }) => id === item.id),
  }));
};

const { marquee, getItemProps, getSurfaceProps } = useSelection({
  items,
  selected,
  onChange: ids => (selected.value = ids),
  getFrame: item => item.frame,
  surface,
});
const group = useGroup({
  items: computed(() => items.value.filter(({ id }) => selected.value.includes(id))),
  getFrame: item => item.frame,
  onChange: update,
  surface,
});
</script>

<template>
  <div class="toolbar">
    <button @click="group.arrange(frames => alignFrames(frames, 'left'))">Align left</button>
  </div>
  <Surface ref="surface" v-bind="getSurfaceProps()" class="canvas">
    <div
      v-for="item in items"
      :key="item.id"
      v-bind="mergeProps(getItemProps(item), group.getDragProps())"
      class="box"
      :data-selected="selected.includes(item.id)"
      :style="toStyle(item.frame)"
    />
    <Transformer v-bind="group.getTransformerProps()" :draggable="false" />
    <div v-if="marquee" class="marquee" :style="toStyle(marquee)" />
  </Surface>
</template>
