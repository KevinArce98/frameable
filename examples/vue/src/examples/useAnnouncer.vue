<script setup lang="ts">
import { Surface, Transformer, useAnnouncer } from 'frameable-vue';
import { ref } from 'vue';

const frame = ref({ x: 80, y: 80, width: 240, height: 160, rotation: 0 });
const { getLiveRegionProps, onTransaction } = useAnnouncer();
</script>

<template>
  <Surface class="canvas">
    <Transformer v-model:frame="frame" @transaction="onTransaction">
      Focus me and press the arrow keys
    </Transformer>
    <div v-bind="getLiveRegionProps()" />
  </Surface>
</template>
