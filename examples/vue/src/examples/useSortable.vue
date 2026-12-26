<script setup lang="ts">
import { Surface, arrangeFrames, toStyle, useSortable } from 'frameable-vue';
import type { SurfaceHandle } from 'frameable-vue';
import { computed, ref } from 'vue';

const column = { x: 80, y: 80, width: 200, height: 400, rotation: 0 };
const surface = ref<SurfaceHandle | null>(null);
const tasks = ref([{ id: 'Plan' }, { id: 'Build' }, { id: 'Ship' }]);
const frames = computed(() =>
  arrangeFrames(
    tasks.value.map(() => ({ width: 200, height: 48 })),
    { x: column.x, y: column.y, gap: 8 }
  )
);
const frameOf = (id: string) =>
  frames.value[tasks.value.findIndex(task => task.id === id)] ?? column;

const { activeId, draggedFrame, getItemProps, getListProps } = useSortable({
  lists: () => [{ id: 'tasks', items: tasks.value, frame: column, label: 'Tasks' }],
  getFrame: task => frameOf(task.id),
  onChange: ([next]) => {
    if (next) tasks.value = [...next.items];
  },
  pressDelay: 200,
  surface,
});
</script>

<template>
  <Surface ref="surface" class="canvas">
    <div v-bind="getListProps('tasks')" :style="toStyle(column)" />
    <div
      v-for="task in tasks"
      :key="task.id"
      v-bind="getItemProps(task)"
      class="box"
      :style="toStyle((activeId === task.id && draggedFrame) || frameOf(task.id))"
    >
      {{ task.id }}
    </div>
  </Surface>
</template>
