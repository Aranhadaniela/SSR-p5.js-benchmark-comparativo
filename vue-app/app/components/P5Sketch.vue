<template>
  <div id="sketch-host" ref="hostRef" />
  <div class="metrics">
    <div class="metric">
      <label>Framework</label>
      <span>Vue (Nuxt)</span>
    </div>
    <div class="metric">
      <label>HTML inicial</label>
      <span>Server-rendered (SSR)</span>
    </div>
    <div class="metric">
      <label>Mount no cliente</label>
      <span>{{ mountLabel }}</span>
    </div>
    <div class="metric">
      <label>Init do sketch p5.js</label>
      <span>{{ sketchInitLabel }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { flowFieldSketch } from "../sketch";

const hostRef = ref<HTMLDivElement | null>(null);
const mountMs = ref<number | null>(null);
const sketchInitMs = ref<number | null>(null);
let instance: { remove?: () => void } | undefined;

const mountLabel = computed(() =>
  mountMs.value === null ? "…" : `${mountMs.value.toFixed(1)} ms`,
);
const sketchInitLabel = computed(() =>
  sketchInitMs.value === null ? "…" : `${sketchInitMs.value.toFixed(1)} ms`,
);

onMounted(async () => {
  const mount = performance.now();
  const { default: P5 } = await import("p5");
  const initStart = performance.now();

  instance = new P5((p: any) => {
    flowFieldSketch(p);
    const userSetup = p.setup;
    p.setup = () => {
      userSetup();
      mountMs.value = mount;
      sketchInitMs.value = performance.now() - initStart;
    };
  }, hostRef.value!);
});

onBeforeUnmount(() => {
  instance?.remove?.();
});
</script>
