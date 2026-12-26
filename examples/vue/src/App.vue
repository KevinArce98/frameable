<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue';
import type { Component } from 'vue';

const modules = import.meta.glob<Component>('./examples/*.vue', { eager: true, import: 'default' });
const examples = Object.entries(modules).map(([path, component]) => ({
  name: path.replace('./examples/', '').replace('.vue', ''),
  component,
}));

const hash = ref(location.hash.slice(1));
const followHash = () => {
  hash.value = location.hash.slice(1);
};
window.addEventListener('hashchange', followHash);
onScopeDispose(() => window.removeEventListener('hashchange', followHash));

const current = computed(() => examples.find(({ name }) => name === hash.value) ?? examples[0]);
</script>

<template>
  <nav>
    <h1>Examples</h1>
    <a
      v-for="{ name } in examples"
      :key="name"
      :href="`#${name}`"
      :aria-current="name === current?.name ? 'page' : undefined"
    >
      {{ name }}
    </a>
  </nav>
  <main>
    <component :is="current?.component" />
  </main>
</template>
