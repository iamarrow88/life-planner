<script setup lang="ts">
import { ref } from 'vue'
import AutoTextarea from './AutoTextarea.vue'

/** Быстрый ввод новой задачи: одна строка и кнопка «+». В слот можно положить, например, выбор даты */
defineProps<{ placeholder: string }>()
const emit = defineEmits<{ add: [title: string] }>()
const text = ref('')
function submit() {
  const title = text.value.trim(); if (!title) return
  text.value = ''
  emit('add', title)
}
</script>

<template>
  <form class="card mb-5 flex items-center gap-2 p-2" data-test="quick-add" @submit.prevent="submit">
    <AutoTextarea v-model="text" single-line :maxlength="500" class="!w-auto min-w-0 flex-1" :placeholder="placeholder" @submit="submit" />
    <slot />
    <button class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand text-xl text-white shadow-[0_2px_8px_rgba(124,92,230,0.30)] transition active:scale-95 disabled:opacity-40" :disabled="!text.trim()" aria-label="Добавить задачу">+</button>
  </form>
</template>
