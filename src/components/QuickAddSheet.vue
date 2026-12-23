<script setup lang="ts">
import { vSwipeClose } from '../lib/swipeClose'
import { computed, nextTick, ref, watch } from 'vue'
import { useApp } from '../stores/app'
import { addContext, quickAddOpen, setQuickAddBack } from '../lib/quickAdd'
import { shortDate } from '../lib/time'
import { parseTags, uniqTags } from '../lib/tags'
import { defaultSchedule } from '../lib/habitSchedule'
import { matches } from '../lib/recurrence'
import type { HabitSchedule as Schedule, Recurrence, Subtask } from '../types'
import AutoTextarea from './AutoTextarea.vue'
import EstimateInput from './EstimateInput.vue'
import ComplexityPicker from './ComplexityPicker.vue'
import TagInput from './TagInput.vue'
import HabitSchedule from './HabitSchedule.vue'
import { useBackdrop } from '../lib/backdrop'
import DateSheet, { type WhenPick } from './DateSheet.vue'
import Icon from './Icon.vue'

/** Новая задача: такая же карточка, как у открытой задачи, — название, заметки, ряд значков, место и «Сохранить» */
const app = useApp()
const title = ref('')
const note = ref('')
const date = ref('')
const evening = ref(false)
const anytime = ref(false)
const someday = ref(false)
const time = ref('')
const remind = ref('')
const remindTouched = ref(false)
const deadline = ref('')
const tags = ref<string[]>([])
const showTags = ref(false)
const tagInput = ref<{ flush: () => void } | null>(null)
const items = ref<Subtask[]>([])
const showList = ref(false)
const item = ref('')
const itemInput = ref<HTMLInputElement | null>(null)
const sphereId = ref('')
const projectId = ref('')
const priority = ref<number | null>(null)
const estimate = ref<number | null>(null)
const complexity = ref<number | null>(null)
const budget = ref<number | null>(null)
const repeat = ref(false)
const schedule = ref<Schedule>(defaultSchedule())
const sheet = ref<'' | 'when' | 'deadline' | 'move' | 'more'>('')
const busy = ref(false)

const remindOptions = [['', 'нет'], ['0', 'в начале'], ['5', 'за 5 мин'], ['10', 'за 10 мин'], ['15', 'за 15 мин'], ['30', 'за 30 мин'], ['60', 'за 1 час']]
const priorities = [
  { v: 1, label: 'Высокий', cls: 'bg-red-300' },
  { v: 2, label: 'Средний', cls: 'bg-orange-300' },
  { v: 3, label: 'Низкий', cls: 'bg-yellow-300' },
]

watch(quickAddOpen, o => {
  if (!o) return
  const c = addContext()
  title.value = ''; note.value = ''; date.value = c.date ?? ''; evening.value = false
  anytime.value = !!c.anytime && app.anytimeReady; someday.value = !!c.someday || (!!c.anytime && !app.anytimeReady)
  time.value = ''; remind.value = ''; remindTouched.value = false; deadline.value = ''
  tags.value = [...(c.tags ?? [])]; showTags.value = false; items.value = []; showList.value = false; item.value = ''
  sphereId.value = c.sphere_id ?? ''; projectId.value = c.project_id ?? ''
  priority.value = null; estimate.value = null; complexity.value = null; budget.value = null
  repeat.value = false; schedule.value = defaultSchedule(c.date || app.today); sheet.value = ''; busy.value = false
})

const close = () => { quickAddOpen.value = false }
setQuickAddBack(() => { if (sheet.value) sheet.value = ''; else close() })

const dayLabel = (d: string) => (d === app.today ? 'Сегодня' : d === app.addDays(app.today, 1) ? 'Завтра' : shortDate(d))
const whenLabel = computed(() => {
  if (date.value) return (date.value === app.today && evening.value ? 'Вечером' : dayLabel(date.value) + (evening.value ? ', вечером' : '')) + (time.value ? ` · ${time.value}` : '')
  return anytime.value ? 'В любое время' : someday.value ? 'Когда-нибудь' : ''
})
/** Без даты и без сферы задача попадает во «Входящие» */
const toInbox = computed(() => !date.value && !repeat.value && !anytime.value && !someday.value)
const placeLabel = computed(() => app.projectById(projectId.value || null)?.name ?? app.sphereById(sphereId.value || null)?.name ?? (toInbox.value ? 'Входящие' : 'Без проекта'))
function moveTo(sphere: string, project = '') { sphereId.value = sphere; projectId.value = project; sheet.value = '' }

function clearTime() { time.value = ''; remind.value = ''; remindTouched.value = false }
function pickWhen(p: WhenPick) {
  anytime.value = !!p.anytime; someday.value = p.someday
  date.value = p.anytime || p.someday ? '' : p.date
  evening.value = !!date.value && p.evening
  if (!date.value) { clearTime(); repeat.value = false }
  sheet.value = ''
}
function onTimeInput() {
  if (time.value && !remind.value && !remindTouched.value) remind.value = '0'
}
function toggleRepeat() {
  repeat.value = !repeat.value
  if (!repeat.value) return
  someday.value = false; anytime.value = false
  schedule.value = defaultSchedule(date.value || app.today)
}

async function startChecklist() {
  showList.value = true
  await nextTick()
  itemInput.value?.focus()
}
function addItem() {
  const t = item.value.trim(); if (!t) return
  items.value.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2), title: t, done: false })
  item.value = ''
}

const ruleFields = computed(() => {
  const s = schedule.value
  return {
    freq: s.freq, interval_n: s.interval_n, mode: s.mode, starts_on: s.starts_on || date.value || app.today,
    weekdays: s.freq === 'week' && s.mode === 'schedule' ? [...s.weekdays].sort() : null,
  }
})
const needDays = computed(() => repeat.value && schedule.value.freq === 'week' && schedule.value.mode === 'schedule' && !schedule.value.weekdays.length)
/** Первая дата по правилу — если у повторяющейся задачи дату не выбрали */
function firstDate(): string {
  const r = { ...ruleFields.value, id: '', title: '', sphere_id: null, start_time: null, estimate_minutes: null, month_day: null, ends_on: null } as Recurrence
  if (r.mode === 'after_completion') return r.starts_on
  for (let i = 0; i <= 7 * 367; i++) { const d = app.addDays(r.starts_on, i); if (matches(r, d)) return d }
  return r.starts_on
}

async function add() {
  if (!title.value.trim() || busy.value || needDays.value) return
  tagInput.value?.flush()
  addItem()
  busy.value = true
  const due = date.value || (repeat.value ? firstDate() : null)
  const p = app.tagsReady ? parseTags(title.value) : { title: title.value.trim(), tags: [] }
  const start = due && time.value ? `${time.value}:00` : null
  const fields = {
    title: p.title, note: note.value.trim() || null, sphere_id: sphereId.value || null, project_id: sphereId.value && projectId.value ? projectId.value : null,
    start_time: start, estimate_minutes: estimate.value, remind_before_minutes: start && remind.value !== '' ? Number(remind.value) : null,
    ...(app.tagsReady ? { tags: uniqTags([...tags.value, ...p.tags]) } : {}),
    ...(app.complexityReady ? { complexity: complexity.value } : {}),
    ...(app.budgetReady && Number(budget.value) > 0 ? { budget: Math.round(Number(budget.value) * 100) / 100 } : {}),
  }
  const subtasks = app.subtasksReady && items.value.length ? { subtasks: items.value } : {}
  const rule = repeat.value ? { ...ruleFields.value } : null
  const task = await app.addTask({
    ...fields, ...subtasks, due_date: due, status: toInbox.value ? 'inbox' : 'planned',
    ...(app.showPriority && priority.value ? { priority: priority.value } : {}),
    ...(app.deadlineReady && deadline.value ? { deadline: deadline.value } : {}),
    ...(app.eveningReady && due ? { evening: evening.value } : {}),
    ...(app.anytimeReady && !due && anytime.value ? { anytime: true } : {}),
  })
  busy.value = false
  if (!task) return // ошибка: окно остаётся, набранное не пропадает
  const where = due ? dayLabel(due) : anytime.value ? 'В любое время' : someday.value ? 'Когда-нибудь' : placeLabel.value
  close()
  if (rule) await app.attachRecurrence(task.id, { ...fields, ...rule, ...subtasks })
  app.showNotice('Задача добавлена: ' + where)
}
/** Свайп вниз и подложка: задача сохраняется. Без названия или дней повтора сохранить нельзя — тогда спрашиваем */
function dismiss() {
  if (busy.value) return
  const empty = !title.value.trim()
  if (empty && !note.value.trim() && !items.value.length && !item.value.trim()) return close()
  const problem = empty ? 'у задачи нет названия' : needDays.value ? 'у повтора не выбраны дни недели' : ''
  if (!problem) { void add(); return }
  if (window.confirm(`Задачу не сохранить: ${problem}. Закрыть без сохранения?`)) close()
}
const bd = useBackdrop(dismiss)
const iconBtn = 'grid h-9 w-9 place-items-center rounded-full hover:bg-accent-soft'
</script>

<template>
  <Teleport to="body">
    <div v-if="quickAddOpen" class="fixed inset-0 z-50 flex items-end justify-center backdrop md:items-center" role="dialog" aria-label="Новая задача" @keydown.esc="close" @pointerdown="bd.down" @click="bd.click">
      <form v-swipe-close="dismiss" class="flex max-h-[92vh] w-full max-w-md flex-col overflow-y-auto rounded-t-3xl bg-card md:rounded-3xl" data-test="quick-sheet" @submit.prevent="add">
        <div class="flex flex-col gap-3 px-5 pb-3 pt-5">
          <p v-if="app.error" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{{ app.error }}</p>
          <div class="flex items-start gap-3">
            <span class="mt-0.5 h-[22px] w-[22px] shrink-0 rounded-full border-[1.5px] border-mute/40" aria-hidden="true"></span>
            <div class="min-w-0 flex-1">
              <AutoTextarea v-model="title" single-line :maxlength="500" placeholder="Новая задача" autofocus class="!rounded-none !border-0 !bg-transparent !p-0 !text-[17px] font-semibold !ring-0" @submit="add" />
              <AutoTextarea v-model="note" class="mt-1 max-h-[30vh] !overflow-y-auto !rounded-none !border-0 !bg-transparent !p-0 !ring-0" :min-rows="1" placeholder="Заметки" />
            </div>
            <button type="button" class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-bg text-lg leading-none text-mute" aria-label="Закрыть" @click="close">×</button>
          </div>

          <div class="flex flex-col gap-3 pl-[34px]">
            <div v-if="showList" class="space-y-1" data-test="quick-checklist">
              <div v-for="(s, i) in items" :key="s.id" class="flex items-center gap-2 border-b border-line py-1.5 text-[15px]">
                <span class="h-3.5 w-3.5 shrink-0 rounded-full border-[1.5px] border-accent"></span>
                <span class="min-w-0 flex-1 break-words">{{ s.title }}</span>
                <button type="button" class="px-1 text-mute" :aria-label="'Убрать: ' + s.title" @click="items.splice(i, 1)">×</button>
              </div>
              <input ref="itemInput" v-model="item" class="w-full bg-transparent py-1 text-[15px] outline-none" maxlength="200" placeholder="Добавить пункт" enterkeyhint="next" @keydown.enter.prevent="addItem" />
            </div>
            <div v-if="whenLabel || deadline || repeat" class="flex flex-wrap gap-2">
              <button v-if="whenLabel" type="button" class="chip !py-1.5 !text-[13px]" data-test="quick-when-chip" @click="sheet = 'when'">{{ whenLabel }}</button>
              <button v-if="deadline" type="button" class="chip !py-1.5 !text-[13px]" @click="sheet = 'deadline'"><Icon name="flag" :size="13" /> Дедлайн: {{ dayLabel(deadline) }}</button>
              <button v-if="repeat" type="button" class="chip !py-1.5 !text-[13px]" :class="needDays && '!text-red-600'" @click="sheet = 'when'"><Icon name="repeat" :size="13" /> {{ needDays ? 'Выберите дни повтора' : 'Повтор' }}</button>
            </div>
            <TagInput v-if="app.tagsReady" v-show="showTags || tags.length" ref="tagInput" v-model="tags" />
            <div class="flex justify-end gap-1 text-mute">
              <button type="button" :class="iconBtn" aria-label="Когда" data-test="quick-open-when" @click="sheet = 'when'"><Icon name="calendar" :size="19" /></button>
              <button v-if="app.tagsReady" type="button" :class="iconBtn" aria-label="Теги" @click="showTags = !showTags"><Icon name="tag" :size="19" /></button>
              <button v-if="app.subtasksReady" type="button" :class="iconBtn" aria-label="Чек-лист" data-test="quick-open-list" @click="startChecklist"><Icon name="checklist" :size="19" /></button>
              <button v-if="app.deadlineReady" type="button" :class="iconBtn" aria-label="Дедлайн" @click="sheet = 'deadline'"><Icon name="flag" :size="19" /></button>
              <button type="button" :class="iconBtn" aria-label="Ещё" data-test="quick-open-more" @click="sheet = 'more'"><Icon name="more" :size="20" /></button>
            </div>
          </div>
        </div>

        <div class="safe-bottom sticky bottom-0 z-10 flex items-center justify-between gap-3 border-t border-line bg-bg px-3 py-2">
          <button type="button" class="flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-medium text-ink" data-test="quick-open-move" @click="sheet = 'move'">
            <Icon name="folder" :size="17" class="text-accent" /> <span class="truncate">{{ placeLabel }}</span>
          </button>
          <button class="btn-primary shrink-0 !py-2" :disabled="!title.trim() || busy || needDays">Сохранить</button>
        </div>
      </form>

      <DateSheet v-if="sheet === 'when'" title="Когда" :date="date" :evening="evening" :someday="someday" :anytime="anytime" :can-anytime="app.anytimeReady" :can-evening="app.eveningReady" @pick="pickWhen" @close="sheet = ''">
        <div class="space-y-3 border-t border-line pt-3">
          <div class="grid grid-cols-2 gap-2">
            <label class="min-w-0 text-xs text-mute">Время
              <input v-model="time" type="time" class="input mt-1 !px-2" :disabled="!date" @input="onTimeInput" @change="onTimeInput" />
            </label>
            <label class="min-w-0 text-xs text-mute">Напомнить
              <select v-model="remind" class="input mt-1 !px-2" :disabled="!date || !time" @change="remindTouched = true">
                <option v-for="o in remindOptions" :key="o[0]" :value="o[0]">{{ o[1] }}</option>
              </select>
            </label>
          </div>
          <button type="button" class="chip py-1" :class="repeat && 'chip-on'" :aria-pressed="repeat" data-test="quick-repeat" @click="toggleRepeat"><Icon name="repeat" :size="13" /> Повторять</button>
          <HabitSchedule v-if="repeat" v-model="schedule" kind="task" start-open />
        </div>
      </DateSheet>

      <DateSheet v-if="sheet === 'deadline'" title="Дедлайн" mode="deadline" :date="deadline" @pick="deadline = $event.date; sheet = ''" @close="sheet = ''" />

      <div v-if="sheet === 'move'" class="fixed inset-0 z-40 flex items-end justify-center bg-black/25 md:items-center" @click.self="sheet = ''">
        <div v-swipe-close="() => (sheet = '')" class="safe-bottom max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-4 md:rounded-3xl" role="dialog" aria-label="Куда положить">
          <h3 class="mb-2 px-2 text-base font-bold">Куда положить</h3>
          <button type="button" class="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-[15px]" :class="!sphereId && 'bg-accent-soft'" @click="moveTo('')">{{ toInbox ? 'Входящие' : 'Без проекта' }}</button>
          <template v-for="s in app.spheres" :key="s.id">
            <button type="button" class="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-[15px] font-semibold" :class="sphereId === s.id && !projectId && 'bg-accent-soft'" @click="moveTo(s.id)">
              <span class="h-3 w-3 rounded" :style="{ background: s.color }"></span>{{ s.name }}
            </button>
            <button v-for="p in app.projectsOf(s.id)" :key="p.id" type="button" class="flex w-full items-center gap-3 rounded-xl py-2.5 pl-8 pr-2 text-left text-[15px]" :class="projectId === p.id && 'bg-accent-soft'" @click="moveTo(s.id, p.id)">
              <span class="h-3.5 w-3.5 rounded-full border-2 border-mute/60"></span>{{ p.name }}
            </button>
          </template>
        </div>
      </div>

      <div v-if="sheet === 'more'" class="fixed inset-0 z-40 flex items-end justify-center bg-black/25 md:items-center" @click.self="sheet = ''">
        <div v-swipe-close="() => (sheet = '')" class="safe-bottom max-h-[85vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-card p-5 md:rounded-3xl" role="dialog" aria-label="Ещё">
          <div v-if="app.showPriority" class="flex items-center gap-2" role="group" aria-label="Приоритет">
            <span class="text-xs text-mute">Приоритет</span>
            <button v-for="p in priorities" :key="p.v" type="button" class="h-6 w-6 rounded-full ring-offset-2 ring-offset-card" :class="[p.cls, priority === p.v && 'ring-2 ring-ink']"
              :aria-label="'Приоритет: ' + p.label.toLowerCase()" :aria-pressed="priority === p.v" @click="priority = priority === p.v ? null : p.v"></button>
          </div>
          <div>
            <div class="mb-1 text-xs text-mute">Займёт, минут</div>
            <div class="flex flex-wrap items-center gap-1.5">
              <EstimateInput v-model="estimate" width="!w-20 !px-2" />
              <button v-for="m in [15, 30, 45, 60, 90]" :key="m" type="button" class="chip px-2.5 py-1.5" :class="estimate === m && 'chip-on'" @click="estimate = estimate === m ? null : m">{{ m }}</button>
            </div>
          </div>
          <div v-if="app.showComplexity" class="flex flex-wrap items-center gap-2 text-xs text-mute">
            <span>Сложность</span>
            <ComplexityPicker v-model="complexity" labels />
          </div>
          <label v-if="app.showBudget" class="flex items-center gap-2 text-xs text-mute">Бюджет
            <input v-model.number="budget" type="number" min="0" step="0.01" inputmode="decimal" class="input !w-28 !px-2 !py-1.5 text-sm" placeholder="BYN" />
          </label>
          <button type="button" class="btn-soft w-full" @click="sheet = ''">Готово</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
