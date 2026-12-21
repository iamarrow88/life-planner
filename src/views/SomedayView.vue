<script setup lang="ts">
import { computed } from 'vue'
import { useApp } from '../stores/app'
import type { Task } from '../types'
import ListHeader from '../components/ListHeader.vue'
import QuickAdd from '../components/QuickAdd.vue'
import TaskRow from '../components/TaskRow.vue'

/** «Когда-нибудь»: задачи без даты, до которых руки дойдут не сейчас. Залежавшиеся — сверху с вопросом «решить?» */
const app = useApp()
const stale = computed(() => app.staleDeferred)
interface Group { id: string | null; name: string; color: string | null; tasks: Task[] }
const groups = computed<Group[]>(() => {
  const by = new Map<string | null, Task[]>()
  for (const t of app.freshDeferred) {
    const id = t.sphere_id && app.sphereById(t.sphere_id) ? t.sphere_id : null
    by.set(id, [...(by.get(id) ?? []), t])
  }
  const order = app.data.spheres.map(s => s.id)
  return [...by.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : order.indexOf(a) - order.indexOf(b)))
    .map(([id, tasks]) => { const s = id ? app.sphereById(id) : null; return { id, name: s?.name ?? 'Без сферы', color: s?.color ?? null, tasks } })
})
const total = computed(() => app.deferred.length)
const add = (title: string) => app.addTask({ title, status: 'planned', due_date: null })
const toToday = (id: string) => app.updateTask(id, { due_date: app.today })
</script>

<template>
  <ListHeader title="Когда-нибудь" icon="someday" :subtitle="total ? 'Задач без даты: ' + total : ''" />
  <QuickAdd placeholder="Идея или дело без срока…" @add="add" />

  <section v-if="stale.length" class="mb-6" data-test="someday-stale">
    <h2 class="mb-2 px-1"><span class="text-lg font-bold">Пора решить</span> <span class="text-sm text-mute">лежат больше {{ app.staleDays }} дн.</span></h2>
    <ul class="card divide-y divide-line">
      <li v-for="t in stale" :key="t.id">
        <TaskRow :task="t">
          <span class="flex shrink-0 flex-col items-stretch gap-1">
            <button type="button" class="chip hover:chip-on justify-center" @click="toToday(t.id)">Сегодня</button>
            <button type="button" class="chip hover:chip-on justify-center" data-test="stale-snooze" @click="app.snoozeTask(t.id)">Ещё отложить</button>
          </span>
        </TaskRow>
      </li>
    </ul>
  </section>

  <section v-for="g in groups" :key="g.id ?? 'none'" class="mb-6">
    <h2 class="mb-2 flex items-center gap-2 px-1 text-lg font-bold">
      <span v-if="g.color" class="h-2.5 w-2.5 rounded-full" :style="{ background: g.color }"></span>{{ g.name }}
    </h2>
    <ul class="card divide-y divide-line">
      <li v-for="t in g.tasks" :key="t.id">
        <TaskRow :task="t"><button type="button" class="chip shrink-0 hover:chip-on" title="Взять в работу сегодня" @click="toToday(t.id)">Сегодня</button></TaskRow>
      </li>
    </ul>
  </section>

  <p v-if="!total" class="card p-6 text-center text-sm text-mute">Здесь будет то, что не горит: идеи и дела без срока.</p>
</template>
