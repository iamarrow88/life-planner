<script setup lang="ts">
import NavIcon from './NavIcon.vue'

/** Заголовок экрана-списка: значок на градиенте, крупное название и мелкая подпись справа от значка */
defineProps<{ title: string; icon: 'inbox' | 'today' | 'upcoming' | 'someday' | 'logbook' | 'anytime' | 'spheres' | 'misc' | 'more'; subtitle?: string }>()
</script>

<template>
  <header class="mb-5 flex items-center gap-3">
    <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-[0_2px_10px_rgba(124,92,230,0.30)]"><NavIcon :name="icon" /></span>
    <div class="min-w-0 flex-1">
      <h1 class="truncate text-2xl font-bold leading-tight">{{ title }}</h1>
      <p v-if="subtitle" class="text-sm text-mute">{{ subtitle }}</p>
    </div>
    <slot />
  </header>
</template>
