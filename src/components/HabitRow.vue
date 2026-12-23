<script setup lang="ts">
import { computed } from 'vue'
import { useApp } from '../stores/app'
import type { Habit } from '../types'
import { entrySeconds, hhmm, shortDate } from '../lib/time'

const props = defineProps<{ habit: Habit; sortable?: boolean }>()
const app = useApp()
const target = computed(() => props.habit.target_value ?? 1)

const timerMinutes = computed(() => {
  let sec = 0
  for (const e of app.data.timeEntries) {
    if (e.habit_id !== props.habit.id) continue
    const d = new Date(e.started_at)
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    if (day === app.today) sec += entrySeconds(e, app.now)
  }
  return Math.floor(sec / 60)
})
const value = computed(() => (props.habit.kind === 'timer' ? timerMinutes.value : app.habitValue(props.habit.id)))
const done = computed(() => value.value >= target.value)
const isRunning = computed(() => app.running?.habit_id === props.habit.id)
const status = computed(() => app.habitStatusOf(props.habit.id))
/** Подпись про расписание: когда следующий раз или с какого дня привычка ждёт */
const note = computed(() => {
  const st = status.value
  if (!app.habitActiveOn(props.habit, app.today)) return st.due ? `с ${shortDate(st.due)}` : 'сейчас не активна'
  if (!st.scheduled) return st.due ? `следующий раз: ${shortDate(st.due)}` : ''
  if (props.habit.mode === 'after_completion' && st.due && st.due < app.today && !done.value) return `ждёт с ${shortDate(st.due)}`
  return ''
})
const late = computed(() => status.value.scheduled && !!note.value)
/** Нажатие на квадратик: отметить, прибавить раз или запустить таймер */
function tap() {
  const h = props.habit
  if (h.kind === 'timer') void (isRunning.value ? app.stopTimer() : app.startTimer({ habit_id: h.id }))
  else void app.bumpHabit(h, done.value ? -1 : 1)
}
const tapLabel = computed(() => {
  if (props.habit.kind === 'timer') return isRunning.value ? 'Остановить таймер' : 'Запустить таймер'
  if (done.value) return 'Снять отметку'
  return props.habit.kind === 'counter' ? 'Отметить ещё раз' : 'Выполнено'
})
</script>

<!-- Строка привычки выглядит как строка задачи: квадратик, название и мелкая подпись; остальное — в карточке -->
<template>
  <div class="task-row" :data-long-press="sortable || undefined">
    <div class="task-row-body flex items-start gap-3.5 px-4 py-2.5">
      <button type="button" class="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border-[1.5px] transition"
        :class="isRunning ? 'border-transparent bg-brand text-white' : done ? 'check-done border-transparent bg-brand text-white' : habit.kind === 'plain' ? 'border-mute/50 hover:border-accent' : 'border-mute/50 text-accent hover:border-accent'"
        :aria-label="tapLabel + ': ' + habit.name" data-test="habit-check" @click="tap">
        <svg v-if="isRunning" width="9" height="9" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="18" height="18" rx="3" /></svg>
        <svg v-else-if="done" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
        <svg v-else-if="habit.kind === 'timer'" width="9" height="9" viewBox="0 0 24 24" fill="currentColor"><path d="M6 3v18l15-9z" /></svg>
        <svg v-else-if="habit.kind === 'counter'" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M12 4v16M4 12h16" /></svg>
      </button>
      <button type="button" class="min-w-0 flex-1 text-left" :aria-label="'Редактировать привычку: ' + habit.name" @click="app.openHabit(habit.id)">
        <span class="block text-base leading-snug [overflow-wrap:anywhere]" :class="done && 'text-mute line-through'">{{ habit.name }}</span>
        <span v-if="habit.kind !== 'plain' || habit.remind_at || note" class="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-mute">
          <span v-if="habit.remind_at" data-test="habit-time">{{ hhmm(habit.remind_at) }}</span>
          <span v-if="habit.kind === 'counter'">{{ value }} / {{ target }}</span>
          <span v-else-if="habit.kind === 'timer'" class="tabular-nums" :class="isRunning && 'font-semibold text-accent'">{{ value }} / {{ target }} мин</span>
          <span v-if="note" :class="late && 'text-amber-700'" data-test="habit-note">{{ note }}</span>
        </span>
      </button>
      <button v-if="habit.kind === 'counter' && value > 0 && !done" type="button" class="-my-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-lg text-mute hover:bg-accent-soft hover:text-accent" :aria-label="'Убавить: ' + habit.name" @click="app.bumpHabit(habit, -1)">−</button>
    </div>
  </div>
</template>
