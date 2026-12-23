<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useApp } from '../stores/app'
import DateSheet, { type WhenPick } from './DateSheet.vue'
import { hhmm } from '../lib/time'

/** Быстрый выбор даты задачи: свайп строки вправо и кнопка «Перенести…» в уведомлении */
const app = useApp()
const task = computed(() => app.data.tasks.find(t => t.id === app.postponeSheetId) ?? null)
const time = ref('')
watch(() => task.value?.id, () => { time.value = hhmm(task.value?.start_time ?? null) || '' }, { immediate: true })

async function pick(p: WhenPick) {
  const t = task.value; if (!t) return
  const id = t.id, evening = app.eveningReady ? { evening: p.evening } : {}
  const any = app.anytimeReady ? { anytime: !!p.anytime } : {}
  app.closePostponeSheet()
  if (p.date) {
    const to = await app.postponeTask(id, { date: p.date, time: time.value })
    if (to && p.evening !== !!app.data.tasks.find(x => x.id === id)?.evening) await app.updateTask(id, evening)
  } else {
    await app.updateTask(id, { status: p.someday || p.anytime ? 'planned' : 'inbox', due_date: null, start_time: null, remind_before_minutes: null, ...evening, ...any })
  }
}
async function quick(kind: 'weekend' | 'nextweek') {
  const t = task.value; if (!t) return
  app.closePostponeSheet()
  await app.postponeTask(t.id, kind)
}
</script>

<template>
  <DateSheet v-if="task" :key="task.id" title="Когда" :subtitle="task.title" :date="task.due_date ?? ''" :evening="!!task.evening"
    :someday="task.status === 'planned' && !task.due_date && !task.anytime" :anytime="!!task.anytime" :can-anytime="app.anytimeReady" :can-evening="app.eveningReady" data-test="postpone-sheet" @pick="pick" @close="app.closePostponeSheet()">
    <div class="space-y-2 border-t border-line px-2 pt-3">
      <div class="flex flex-wrap gap-2">
        <button type="button" class="chip py-1.5" data-test="postpone-weekend" @click="quick('weekend')">На выходные</button>
        <button type="button" class="chip py-1.5" data-test="postpone-nextweek" @click="quick('nextweek')">На следующую неделю</button>
      </div>
      <label class="flex items-center gap-2 text-xs text-mute">Время
        <input v-model="time" type="time" class="input !w-28 !px-2 !py-1.5 !text-sm" />
        <span>применится вместе с выбранным днём</span>
      </label>
    </div>
  </DateSheet>
</template>
