<script setup lang="ts">
import { computed, ref } from 'vue'
import { useApp } from '../stores/app'
import { addDays, shortDate } from '../lib/time'
import { dayParts, monthTitle } from '../lib/listDates'
import type { Task } from '../types'
import ListHeader from '../components/ListHeader.vue'
import QuickAdd from '../components/QuickAdd.vue'
import TaskRow from '../components/TaskRow.vue'

/** «Скоро»: задачи с датой после сегодняшнего дня. Ближайшие две недели — по дням, дальше — по месяцам */
const app = useApp()
const day = ref(addDays(app.today, 1))
if (day.value <= app.today) day.value = addDays(app.today, 1)
const NEAR_DAYS = 14

/** Повторяющаяся задача показана одним ближайшим разом, иначе ежедневный повтор занял бы весь список */
const items = computed<Task[]>(() => {
  const seen = new Set<string>()
  return app.data.tasks
    .filter(t => t.status === 'planned' && !!t.due_date && t.due_date > app.today)
    .sort((a, b) => a.due_date!.localeCompare(b.due_date!) || (a.start_time ?? '99').localeCompare(b.start_time ?? '99') || (a.position ?? 0) - (b.position ?? 0))
    .filter(t => {
      if (!t.recurrence_id) return true
      if (seen.has(t.recurrence_id)) return false
      seen.add(t.recurrence_id); return true
    })
})
interface Group { key: string; title: string; sub: string; tasks: Task[]; byMonth: boolean }
const groups = computed<Group[]>(() => {
  const near = addDays(app.today, NEAR_DAYS)
  const out: Group[] = []
  for (const t of items.value) {
    const d = t.due_date!
    const byMonth = d > near
    const key = byMonth ? d.slice(0, 7) : d
    let g = out.find(x => x.key === key)
    if (!g) {
      const p = byMonth ? { title: monthTitle(key), sub: '' } : dayParts(d, app.today)
      g = { key, ...p, tasks: [], byMonth }; out.push(g)
    }
    g.tasks.push(t)
  }
  return out
})
const add = (title: string) => app.addTask({ title, status: 'planned', due_date: day.value })
</script>

<template>
  <ListHeader title="Скоро" icon="upcoming" :subtitle="items.length ? 'Задач впереди: ' + items.length : ''" />
  <QuickAdd placeholder="Новая задача на дату…" @add="add">
    <label class="chip relative shrink-0 cursor-pointer" title="На какую дату">{{ shortDate(day) }}
      <input v-model="day" type="date" :min="addDays(app.today, 1)" class="absolute inset-0 cursor-pointer opacity-0" aria-label="Дата задачи" />
    </label>
  </QuickAdd>

  <section v-for="g in groups" :key="g.key" class="mb-6" :data-test="'upcoming-' + g.key">
    <h2 class="mb-2 flex items-baseline gap-2 px-1"><span class="text-lg font-bold">{{ g.title }}</span><span v-if="g.sub" class="text-sm text-mute">{{ g.sub }}</span></h2>
    <ul class="card divide-y divide-line">
      <li v-for="t in g.tasks" :key="t.id">
        <TaskRow :task="t"><span v-if="g.byMonth" class="shrink-0 text-xs font-medium text-mute">{{ shortDate(t.due_date!) }}</span></TaskRow>
      </li>
    </ul>
  </section>

  <p v-if="!groups.length" class="card p-6 text-center text-sm text-mute">Впереди пусто. Добавь задачу с датой — она появится здесь.</p>
  <p v-else class="px-1 text-xs text-mute">Повторяющиеся задачи показаны ближайшим разом.</p>
</template>
