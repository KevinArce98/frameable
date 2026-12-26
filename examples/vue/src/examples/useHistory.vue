<script setup lang="ts">
import { Surface, Transformer, useHistory } from 'frameable-vue';
import { ref } from 'vue';

const frame = ref({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });
const { canUndo, canRedo, undo, redo, onTransaction } = useHistory({
  value: frame,
  onChange: next => (frame.value = next),
});
</script>

<template>
  <div class="toolbar">
    <button :disabled="!canUndo" @click="undo">Undo</button>
    <button :disabled="!canRedo" @click="redo">Redo</button>
  </div>
  <Surface class="canvas">
    <Transformer v-model:frame="frame" @transaction="onTransaction" />
  </Surface>
</template>
