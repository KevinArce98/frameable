<script setup lang="ts">
import { Surface, Transformer, avoidFrames } from 'frameable-vue';
import type { Frame } from 'frameable-vue';
import { ref } from 'vue';

const newFrame: Frame = { x: 80, y: 80, width: 120, height: 80, rotation: 0 };
const frames = ref<Frame[]>([newFrame, { ...newFrame, x: 280, y: 160 }]);

const add = () => frames.value.push(avoidFrames(newFrame, frames.value) ?? newFrame);
</script>

<template>
  <Surface class="canvas">
    <div class="toolbar">
      <button @click="add">Add</button>
    </div>
    <Transformer
      v-for="(frame, index) in frames"
      :key="index"
      v-model:frame="frames[index]"
      :constraints="{
        operations: ['move', 'resize'],
        minWidth: 40,
        minHeight: 40,
        obstacles: frames.filter(other => other !== frame),
      }"
    />
  </Surface>
</template>
