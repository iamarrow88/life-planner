<script setup lang="ts">
import { ref, watch } from 'vue'
import { useApp } from '../stores/app'
import { addDays } from '../lib/time'
import { quickAddOpen } from '../lib/quickAdd'
import AutoTextarea from './AutoTextarea.vue'

/** Окно «Новая задача»: пишешь название, выбираешь, куда положить (по умолчанию — во «Входящие») */
const app = useApp()
type Dest = 'inbox' | 'today' | 'tomorrow' | 'anytime' | 'someday'
const DESTS: { id: Dest; label: string }[] = [
  { id: 'inbox', label: 'Входящие' }, { id: 'today', label: 'Сегодня' }, { id: 'tomorrow', label: 'Завтра' }, { id: 'anytime', label: 'В любое время' }, { id: 'someday', label: 'Когда-нибудь' },
]
const text = ref('')
const dest = ref<Dest>('inbox')
watch(quickAddOpen, o => { if (o) { text.value = ''; dest.value = 'inbox' } })
const close = () => { quickAddOpen.value = false }
async function add() {
  const title = text.value.trim(); if (!title) return
  const d = dest.value
  close()
  await app.addTask(d === 'inbox' ? { title, status: 'inbox' }
    : d === 'today' ? { title, status: 'planned', due_date: app.today }
    : d === 'tomorrow' ? { title, status: 'planned', due_date: addDays(app.today, 1) }
    : { title, status: 'planned', due_date: null, anytime: d === 'anytime' })
  app.showNotice('Задача добавлена: ' + DESTS.find(x => x.id === d)!.label)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="quickAddOpen" class="fixed inset-0 z-50 flex items-end justify-center md:items-center" role="dialog" aria-label="Новая задача" @keydown.esc="close">
      <div class="backdrop absolute inset-0" @click="close"></div>
      <form class="glass-pop relative w-full max-w-md !rounded-b-none p-4 md:!rounded-b-2xl" data-test="quick-sheet" @submit.prevent="add">
        <AutoTextarea v-model="text" single-line :maxlength="500" placeholder="Новая задача" autofocus @submit="add" />
        <div class="mt-3 flex flex-wrap gap-2">
          <button v-for="d in DESTS.filter(x => x.id !== 'anytime' || app.anytimeReady)" :key="d.id" type="button" class="chip" :class="dest === d.id && 'chip-on'" @click="dest = d.id">{{ d.label }}</button>
        </div>
        <button class="btn-primary mt-4 w-full" :disabled="!text.trim()">Добавить</button>
      </form>
    </div>
  </Teleport>
</template>
