<script setup lang="ts">
import { Surface, Transformer } from 'frameable-vue';
import { ref } from 'vue';

const frame = ref({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });
</script>

<template>
  <Surface class="canvas">
    <Transformer v-model:frame="frame">Drag me</Transformer>
  </Surface>
</template>
