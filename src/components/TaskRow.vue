<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useApp } from '../stores/app'
import type { Task } from '../types'
import { fmtClock, hhmm, shortDate } from '../lib/time'
import { daysBetween } from '../lib/cycle'
import { useSwipe } from '../lib/swipe'
import Icon from './Icon.vue'

/** Строка задачи, как в Things: квадратик, название и мелкая подпись. Всё остальное — в карточке, она открывается по нажатию */
/** sortable — строку можно перетащить долгим нажатием (список с v-drag-sort) */
const props = defineProps<{ task: Task; sortable?: boolean }>()
const app = useApp()
const route = useRoute()
const done = computed(() => props.task.status === 'done')
const isRunning = computed(() => app.running?.task_id === props.task.id)
const hasList = computed(() => !!props.task.subtasks?.length)
/** на странице проекта и сферы проект и так виден из заголовка */
const project = computed(() => (/^\/(projects|spheres)\//.test(route.path) ? null : app.projectById(props.task.project_id)))
const deadline = computed(() => {
  const d = props.task.deadline
  if (!d || done.value) return null
  if (d < app.today) return { late: true, text: `просрочено ${daysBetween(d, app.today)} дн.` }
  return { late: d === app.today, text: d === app.today ? 'сегодня' : shortDate(d) }
})

// ---- Свайпы пальцем: вправо — «Когда», влево — удалить
const swipe = useSwipe({
  enabled: () => true,
  right: () => app.openPostponeSheet(props.task.id),
  left: () => {
    // у повтора нужно выбрать, что удалять, — это делает карточка
    if (props.task.recurrence_id) app.openTask(props.task.id)
    else if (window.confirm(`Удалить задачу «${props.task.title}»?`)) void app.removeTask(props.task.id)
  },
})
</script>

<template>
  <!-- Цвет приоритета — в style.css; у выполненных задач и при выключенном модуле его нет -->
  <div class="task-row" :class="app.showPriority && task.priority && !done ? ['task-pri', 'task-pri-' + task.priority] : undefined" :data-long-press="(sortable && app.orderReady) || undefined">
    <div class="relative overflow-hidden" v-on="swipe.on" @click.capture="swipe.click">
      <div v-if="swipe.dx.value" class="absolute inset-0 flex items-center px-5 text-sm font-semibold text-white" :class="swipe.dx.value > 0 ? 'justify-start bg-accent' : 'justify-end bg-red-500'" aria-hidden="true">
        {{ swipe.dx.value > 0 ? 'Когда' : 'Удалить' }}
      </div>
      <div class="task-row-body relative flex touch-pan-y items-start gap-3.5 px-4 py-2.5" :style="swipe.dx.value ? { transform: `translateX(${swipe.dx.value}px)`, background: 'rgb(var(--bg))' } : undefined">
        <button type="button" class="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border-[1.5px] transition"
          :class="done ? 'check-done border-transparent bg-brand text-white' : 'border-mute/50 hover:border-accent'"
          :aria-label="done ? 'Вернуть в работу' : 'Выполнено'" @click="app.toggleDone(task)">
          <svg v-if="done" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
        </button>
        <button type="button" class="min-w-0 flex-1 text-left" @click="app.openTask(task.id)">
          <span class="block text-base leading-snug [overflow-wrap:anywhere]" :class="done && 'text-mute line-through'">
            {{ task.title }}
            <Icon v-if="hasList" name="checklist" :size="13" class="ml-1 inline text-mute" data-test="has-checklist" />
          </span>
          <span v-if="task.start_time || project || isRunning" class="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-mute">
            <span v-if="task.start_time">{{ hhmm(task.start_time) }}</span>
            <span v-if="project">{{ project.name }}</span>
            <span v-if="isRunning" class="inline-flex items-center gap-1 font-semibold tabular-nums text-accent"><Icon name="timer" :size="12" /> {{ fmtClock(app.taskSeconds(task.id)) }}</span>
          </span>
        </button>
        <span v-if="deadline" class="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs" :class="deadline.late ? 'font-semibold text-red-500' : 'text-mute'" data-test="task-deadline"><Icon name="flag" :size="12" /> {{ deadline.text }}</span>
        <slot />
      </div>
    </div>
  </div>
</template>
