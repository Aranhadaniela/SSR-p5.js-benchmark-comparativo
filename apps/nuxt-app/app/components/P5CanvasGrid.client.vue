<template>
  <div class="canvas-grid">
    <div
      v-for="i in canvasCount"
      :key="i"
      class="p5-host"
      :ref="(el) => setHost(i - 1, el as HTMLDivElement | null)"
    />
  </div>
  <p class="ready-indicator">{{ readyCount }}/{{ canvasCount }} canvases prontos</p>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { movingCircleSketch } from "./sketch";

const DEFAULT_COUNT = 1;
const MAX_COUNT = 50;

// Componente .client.vue: só existe no navegador, então ler
// window.location diretamente é seguro (nunca roda durante o SSR).
const canvasCount = computed(() => {
  const raw = new URLSearchParams(window.location.search).get("canvasCount");
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_COUNT;
  return Math.min(n, MAX_COUNT);
});

const hosts: (HTMLDivElement | null)[] = [];
function setHost(index: number, el: HTMLDivElement | null) {
  hosts[index] = el;
}

const readyCount = ref(0);
let instances: { remove?: () => void }[] = [];

onMounted(async () => {
  const { default: P5 } = await import("p5");
  const count = canvasCount.value;
  let ready = 0;

  hosts.slice(0, count).forEach((host) => {
    if (!host) return;
    const instance = new P5((p: any) => {
      movingCircleSketch(p);
      const userSetup = p.setup;
      p.setup = () => {
        userSetup();
        ready += 1;
        readyCount.value = ready;
        if (ready === count) {
          (window as any).__p5BenchReady = true;
        }
      };
    }, host);
    instances.push(instance);
  });
});

onBeforeUnmount(() => {
  instances.forEach((instance) => instance.remove?.());
  delete (window as any).__p5BenchReady;
});
</script>
