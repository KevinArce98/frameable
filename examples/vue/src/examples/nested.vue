<script setup lang="ts">
import {
  Surface,
  center,
  containsPoint,
  toChildSpace,
  toParentSpace,
  toStyle,
  useFrame,
} from 'frameable-vue';
import type { SurfaceHandle, Transaction } from 'frameable-vue';
import { ref } from 'vue';

const canvas = ref<SurfaceHandle | null>(null);
const inside = ref<SurfaceHandle | null>(null);
const parent = ref({ x: 260, y: 120, width: 300, height: 220, rotation: 15 });
const item = ref({
  isNested: false,
  frame: { x: 60, y: 80, width: 100, height: 60, rotation: 0 },
});

const changeParent = ({ phase, frame }: Transaction) => {
  if (phase !== 'end') return;
  const outer = item.value.isNested ? toParentSpace(frame, parent.value) : frame;
  const isNested = containsPoint(parent.value, center(outer));
  item.value = { isNested, frame: isNested ? toChildSpace(outer, parent.value) : outer };
};

const { getDragProps: getParentDragProps, getRotateProps } = useFrame({
  frame: parent,
  onChange: next => (parent.value = next),
  surface: canvas,
});
const { getDragProps } = useFrame({
  frame: () => item.value.frame,
  onChange: next => (item.value.frame = next),
  onTransaction: changeParent,
  surface: () => (item.value.isNested ? inside.value : canvas.value),
});
</script>

<template>
  <Surface ref="canvas" class="canvas">
    <Surface ref="inside" v-bind="getParentDragProps()" class="container" :style="toStyle(parent)">
      <div v-if="item.isNested" v-bind="getDragProps()" class="box" :style="toStyle(item.frame)">
        Item
      </div>
      <span v-bind="getRotateProps()" class="handle handle--rotate" />
    </Surface>
    <div v-if="!item.isNested" v-bind="getDragProps()" class="box" :style="toStyle(item.frame)">
      Item
    </div>
  </Surface>
</template>
