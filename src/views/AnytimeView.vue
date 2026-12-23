<script setup lang="ts">
import { computed } from 'vue'
import { useApp } from '../stores/app'
import type { Task } from '../types'
import ListHeader from '../components/ListHeader.vue'
import QuickAdd from '../components/QuickAdd.vue'
import TaskRow from '../components/TaskRow.vue'

/** «В любое время»: всё, чем можно заняться уже сейчас — дела без даты и сегодняшние (★); по проектам */
const app = useApp()
const tasks = computed(() => [
  ...app.data.tasks.filter(t => t.status === 'planned' && !!t.due_date && t.due_date <= app.today),
  ...app.anytime,
])
const groups = computed(() => {
  const loose = tasks.value.filter(t => !app.projectById(t.project_id))
  const list: { id: string; name: string; tasks: Task[] }[] = loose.length ? [{ id: '', name: '', tasks: loose }] : []
  for (const p of app.data.projects) {
    const own = tasks.value.filter(t => t.project_id === p.id)
    if (own.length) list.push({ id: p.id, name: p.name, tasks: own })
  }
  return list
})
const add = (title: string) => app.addTask({ title, status: 'planned', due_date: null, anytime: true })
</script>

<template>
  <ListHeader title="В любое время" icon="anytime" />
  <QuickAdd placeholder="Дело, за которое можно взяться в любой момент…" @add="add" />

  <section v-for="g in groups" :key="g.id" class="mb-6">
    <RouterLink v-if="g.id" :to="'/projects/' + g.id" class="mb-2 flex items-center justify-between border-b border-line px-1 pb-1.5 text-base font-bold">
      {{ g.name }}<span class="text-mute">›</span>
    </RouterLink>
    <ul class="card divide-y divide-line">
      <li v-for="t in g.tasks" :key="t.id">
        <TaskRow :task="t"><span v-if="t.due_date" class="shrink-0 text-amber-500" title="Запланировано на сегодня">★</span></TaskRow>
      </li>
    </ul>
  </section>

  <p v-if="!tasks.length" class="card p-6 text-center text-sm text-mute">Здесь будет то, что можно сделать в любой момент.</p>
</template>
