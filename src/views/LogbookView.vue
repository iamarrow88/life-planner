<script setup lang="ts">
import { computed, ref } from 'vue'
import { useApp } from '../stores/app'
import { dayOf } from '../lib/time'
import { dayParts } from '../lib/listDates'
import type { Task } from '../types'
import ListHeader from '../components/ListHeader.vue'
import TaskRow from '../components/TaskRow.vue'

/** «Журнал»: выполненные задачи по дням, новые сверху. Старше трёх месяцев подгружается кнопкой */
const app = useApp()
const q = ref('')
const PAGE = 60
const limit = ref(PAGE)
const nowIso = () => new Date().toISOString()

const found = computed(() => {
  const s = q.value.trim().toLowerCase()
  return app.data.tasks
    .filter(t => t.status === 'done' && (!s || t.title.toLowerCase().includes(s) || (t.tags ?? []).some(g => g.includes(s.replace(/^#/, '')))))
    .map(t => ({ t, at: t.done_at ?? nowIso() }))
    .sort((a, b) => b.at.localeCompare(a.at))
})
interface Group { day: string; title: string; sub: string; tasks: Task[] }
const groups = computed<Group[]>(() => {
  const out: Group[] = []
  for (const { t, at } of found.value.slice(0, limit.value)) {
    const day = dayOf(at)
    let g = out.find(x => x.day === day)
    if (!g) { g = { day, ...dayParts(day, app.today), tasks: [] }; out.push(g) }
    g.tasks.push(t)
  }
  return out
})
const more = computed(() => found.value.length > limit.value)
</script>

<template>
  <ListHeader title="Журнал" icon="logbook" :subtitle="found.length ? 'Сделано: ' + found.length : ''" />
  <input v-model="q" type="search" class="input mb-5" placeholder="Поиск по сделанному" aria-label="Поиск по журналу" />

  <section v-for="g in groups" :key="g.day" class="mb-6">
    <h2 class="mb-2 flex items-baseline gap-2 px-1"><span class="text-lg font-bold">{{ g.title }}</span><span class="text-sm text-mute">{{ g.sub }}</span><span class="ml-auto text-xs text-mute">{{ g.tasks.length }}</span></h2>
    <ul class="card divide-y divide-line">
      <li v-for="t in g.tasks" :key="t.id"><TaskRow :task="t" /></li>
    </ul>
  </section>

  <button v-if="more" type="button" class="btn-ghost w-full" @click="limit += PAGE">Показать ещё</button>
  <button v-else-if="!app.allTasksLoaded" type="button" class="btn-ghost mb-4 w-full" :disabled="app.loadingOld" data-test="load-older" @click="app.loadAllTasks()">{{ app.loadingOld ? 'Загружаю…' : 'Загрузить более ранние' }}</button>
  <p v-if="!found.length" class="card p-6 text-center text-sm text-mute">{{ q ? 'Ничего не нашлось.' : 'Пока нет выполненных задач.' }}</p>
</template>
