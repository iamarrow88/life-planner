<script setup lang="ts">
/** Круг прогресса проекта, как в Things: кольцо и закрашенная доля выполненного */
defineProps<{ value: number; size: number }>()
const C = 2 * Math.PI * 3.5
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" class="shrink-0 text-accent" role="img" :aria-label="'Выполнено ' + Math.round(value * 100) + '%'">
    <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" stroke-width="2" />
    <circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="7" :stroke-dasharray="`${C * value} ${C}`" transform="rotate(-90 12 12)" />
  </svg>
</template>
