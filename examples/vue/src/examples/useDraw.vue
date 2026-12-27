<script setup lang="ts">
import { Surface, toStyle, useDraw } from 'frameable-vue';
import type { Frame, SurfaceHandle } from 'frameable-vue';
import { ref } from 'vue';

const surface = ref<SurfaceHandle | null>(null);
const frames = ref<Frame[]>([]);
const { frame: drawn, getDrawProps } = useDraw({
  onDraw: frame => frames.value.push(frame),
  surface,
});
</script>

<template>
  <Surface ref="surface" v-bind="getDrawProps()" class="canvas">
    <div v-for="(frame, index) in frames" :key="index" class="box" :style="toStyle(frame)" />
    <div v-if="drawn" class="marquee" :style="toStyle(drawn)" />
  </Surface>
</template>
