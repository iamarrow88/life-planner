<script setup lang="ts">
import { vSwipeClose } from '../lib/swipeClose'
import { computed, nextTick, ref, watch } from 'vue'
import { useApp } from '../stores/app'
import { fmtSec, shortDate, ymd } from '../lib/time'
import AutoTextarea from './AutoTextarea.vue'
import EstimateInput from './EstimateInput.vue'
import ComplexityPicker from './ComplexityPicker.vue'
import TagInput from './TagInput.vue'
import SubtaskList from './SubtaskList.vue'
import { parseTags, uniqTags } from '../lib/tags'
import { useBackdrop } from '../lib/backdrop'
import HabitSchedule from './HabitSchedule.vue'
import { ALL_DAYS, defaultSchedule } from '../lib/habitSchedule'
import { matches } from '../lib/recurrence'
import { RULE_KEYS, TEMPLATE_KEYS, type HabitSchedule as Schedule, type NewRecurrence, type Recurrence, type RecurrencePatch, type Task } from '../types'
import Icon from './Icon.vue'
import DateSheet, { type WhenPick } from './DateSheet.vue'

const app = useApp()
const task = computed(() => app.data.tasks.find(t => t.id === app.detailId) ?? null)
const title = ref('')
const note = ref('')
const date = ref('')
const deadline = ref('')
const evening = ref(false)
const anytime = ref(false)
/** Открытая панель поверх карточки */
const sheet = ref<'' | 'when' | 'deadline' | 'move' | 'more'>('')
const showTags = ref(false)
const showList = ref(false)
const time = ref('')
const estimate = ref<number | null>(null)
const tags = ref<string[]>([])
/** Бюджет, BYN (пусто — не задан) */
const budget = ref<number | null>(null)
/** «Без даты»: задачу разобрала, но когда ею заняться — пока не знаю; уходит из «Входящих» в «Отложено без даты» (сфера не обязательна) */
const noDate = ref(false)
/** Поле тегов: тег, который ещё набирают, надо забрать перед сохранением */
const tagInput = ref<{ flush: () => void } | null>(null)
const sphereId = ref('')
const projectId = ref('')
const newProject = ref('')
/** Поле «новый проект» открывается пунктом «＋ Новый проект…» в списке проектов */
const addingProject = ref(false)
const NEW_PROJECT = '__new'
function onProjectPick() {
  if (projectId.value !== NEW_PROJECT) return
  projectId.value = ''; addingProject.value = true
}
/** Новый проект прямо из карточки: создаём в выбранной сфере и сразу выбираем */
async function createProject() {
  const name = newProject.value.trim(); if (!name || !sphereId.value) return
  const p = await app.addProject(sphereId.value, name)
  if (p) { projectId.value = p.id; newProject.value = ''; addingProject.value = false }
}
/** '' — не напоминать, иначе число минут до начала ('0' — в момент начала) */
const remind = ref('')
const remindTouched = ref(false)
// коротко: список стоит в одной строке с датой и временем
const remindOptions = [['', 'нет'], ['0', 'в начале'], ['5', 'за 5 мин'], ['10', 'за 10 мин'], ['15', 'за 15 мин'], ['30', 'за 30 мин'], ['60', 'за 1 час']]
const busy = ref(false)
/** Длительность по умолчанию — 15 минут (её отдельной кнопки нет), кнопки начинаются с 30 */
const DEFAULT_ESTIMATE = 15
const presets = [30, 45, 60, 90, 120]
const isRunning = computed(() => !!task.value && app.running?.task_id === task.value.id)
const spent = computed(() => (task.value ? app.taskSeconds(task.value.id) : 0))
/** Переносы кнопкой «↷»: больше трёх — повод задуматься, подсвечиваем красным */
const postpones = computed(() => task.value?.postpones ?? [])
const showPostpones = ref(false)
const POSTPONE_ALERT = 3
const timesWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'раз' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'раза' : 'раз')
const atDay = (iso: string) => shortDate(ymd(new Date(iso)))  // день переноса по местному времени

// ---- Повтор: правило, по которому создаются следующие задачи (как расписание у привычки)
const rule = computed(() => app.data.recurrences.find(r => r.id === task.value?.recurrence_id) ?? null)
const repeat = ref(false)
const schedule = ref<Schedule>(defaultSchedule())
/** Изменения названия, сферы, времени… у повторяющейся задачи: только эта или и будущие тоже */
const isodow = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return ((new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7) + 1 }
const scheduleOf = (r: Recurrence): Schedule => ({
  freq: r.freq, interval_n: r.interval_n, mode: r.mode, starts_on: r.starts_on,
  weekdays: r.weekdays?.length ? [...r.weekdays] : r.freq === 'week' ? [isodow(r.starts_on)] : [...ALL_DAYS],
})

/** Состояние формы: с ним сравниваем, есть ли несохранённые изменения */
/** Приоритет: 1 высокий, 2 средний, 3 низкий, null — нет; повторное нажатие снимает */
const priority = ref<number | null>(null)
const complexity = ref<number | null>(null)
const priorities = [
  { v: 1, label: 'Высокий', cls: 'bg-red-300' },
  { v: 2, label: 'Средний', cls: 'bg-orange-300' },
  { v: 3, label: 'Низкий', cls: 'bg-yellow-300' },
]
const formState = () => JSON.stringify([deadline.value, evening.value, anytime.value, priority.value, complexity.value, title.value, note.value, tags.value, budget.value, date.value, time.value, estimate.value, noDate.value, sphereId.value, projectId.value,
  remind.value, repeat.value, schedule.value, newProject.value])
let saved = ''
/** × и подложка: правки сохраняются, карточка закрывается. Сохранить нельзя — спрашиваем, закрыть ли без них */
function closeCard() {
  if (busy.value) return
  if (sheet.value) { sheet.value = ''; return }
  tagInput.value?.flush()
  if (formState() === saved) { app.closeTask(); return }
  const problem = !title.value.trim() ? 'у задачи нет названия' : needDays.value ? 'у повтора не выбраны дни недели' : ''
  if (!problem) { void save(); return }
  if (window.confirm(`Изменения не сохранить: ${problem}. Закрыть без них?`)) app.closeTask()
}
app.setCardCloser('task', closeCard)
const bd = useBackdrop(closeCard)
// Форму заполняем, только когда открыли другую задачу: фоновое обновление данных не должно стирать набранный текст
watch(() => task.value?.id, () => {
  const t = task.value
  if (!t) return
  askDelete.value = false; askDeleteSame.value = false
  sheet.value = ''; showTags.value = false; showList.value = false
  deadline.value = t.deadline ?? ''; evening.value = !!t.evening; anytime.value = !!t.anytime && !t.due_date
  priority.value = t.priority ?? null
  complexity.value = t.complexity ?? null
  title.value = t.title; note.value = t.note ?? ''; tags.value = [...(t.tags ?? [])]; date.value = t.due_date ?? ''; time.value = t.start_time?.slice(0, 5) ?? ''
  // у задачи по повтору длительность берётся из правила — 15 по умолчанию не подставляем, чтобы не менять правило
  estimate.value = t.estimate_minutes ?? (t.recurrence_id ? null : DEFAULT_ESTIMATE); budget.value = t.budget == null ? null : Number(t.budget); noDate.value = t.status === 'planned' && !t.due_date && !t.anytime; sphereId.value = t.sphere_id ?? ''; projectId.value = t.project_id ?? ''
  remind.value = t.remind_before_minutes == null ? '' : String(t.remind_before_minutes); remindTouched.value = false
  repeat.value = !!rule.value
  schedule.value = rule.value ? scheduleOf(rule.value) : defaultSchedule(t.due_date ?? app.today)
  newProject.value = ''; addingProject.value = false
  saved = formState()
}, { immediate: true })
function toggleRepeat() {
  repeat.value = !repeat.value
  if (!repeat.value) return
  noDate.value = false // у повторяющейся задачи всегда есть дата
  if (!rule.value) schedule.value = defaultSchedule(date.value || app.today)
}
/** Расписание в виде полей правила */
const ruleFields = computed(() => {
  const s = schedule.value
  return {
    freq: s.freq, interval_n: s.interval_n, mode: s.mode, starts_on: s.starts_on || date.value || app.today,
    weekdays: s.freq === 'week' && s.mode === 'schedule' ? [...s.weekdays].sort() : null,
  }
})
const needDays = computed(() => repeat.value && schedule.value.freq === 'week' && schedule.value.mode === 'schedule' && !schedule.value.weekdays.length)
/** Первая дата по правилу — для задачи без даты, которую делают повторяющейся */
function firstDate(): string {
  const r = { ...ruleFields.value, id: '', title: '', sphere_id: null, start_time: null, estimate_minutes: null, month_day: null, ends_on: null } as Recurrence
  if (r.mode === 'after_completion') return r.starts_on
  for (let i = 0; i <= 7 * 367; i++) { const d = app.addDays(r.starts_on, i); if (matches(r, d)) return d }
  return r.starts_on
}
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
/** Поля задачи, которые правило копирует в каждую новую задачу */
function templateFrom(due: string | null): Pick<NewRecurrence, (typeof TEMPLATE_KEYS)[number]> {
  const st = due && time.value ? `${time.value}:00` : null
  // «#теги», дописанные прямо в название, тоже становятся тегами
  const p = app.tagsReady ? parseTags(title.value) : { title: title.value.trim(), tags: [] }
  return {
    ...(app.tagsReady ? { tags: uniqTags([...tags.value, ...p.tags]) } : {}),
    ...(app.complexityReady ? { complexity: complexity.value } : {}),
    ...(app.budgetReady ? { budget: budget.value == null || (budget.value as unknown) === '' || !(Number(budget.value) > 0) ? null : Math.round(Number(budget.value) * 100) / 100 } : {}),
    title: p.title, note: note.value.trim() || null, sphere_id: sphereId.value || null,
    project_id: sphereId.value && projectId.value ? projectId.value : null, start_time: st, estimate_minutes: estimate.value,
    remind_before_minutes: st && remind.value !== '' ? Number(remind.value) : null,
  }
}
/** Поменяли ли в этот раз что-то из шаблона (название, описание, сферу, время…) */
/** Подзадачи для шаблона повтора: те же пункты, все невыполненные */
const freshSubtasks = () => (task.value?.subtasks ?? []).map(s => ({ ...s, done: false }))
/** Поля, изменённые в этот раз: они сразу применяются и к следующим задачам. Подзадачи живут отдельно: у них своя настройка в SubtaskList */
function changedFields(t: Task, tpl: ReturnType<typeof templateFrom>): RecurrencePatch {
  return Object.fromEntries(TEMPLATE_KEYS.filter(k => k !== 'subtasks' && !same(tpl[k], t[k])).map(k => [k, tpl[k] ?? null]))
}
// Пользователь впервые поставил время начала задаче без времени — предлагаем напомнить в момент начала
function onTimeInput() {
  if (time.value && !remind.value && !remindTouched.value && !task.value?.start_time) remind.value = '0'
}

/** Убрать дату целиком (вместе со временем и напоминанием): после сохранения задача вернётся во «Входящие» */
function resetDate() { date.value = ''; time.value = ''; remind.value = ''; remindTouched.value = true; noDate.value = false }
/** Включить/выключить «Без даты»: дата, время и напоминание убираются */
function toggleNoDate() {
  noDate.value = !noDate.value
  if (noDate.value) { date.value = ''; time.value = ''; remind.value = ''; remindTouched.value = true }
}
/** Явно нажато «Без даты» — задача уходит из «Входящих» в «Отложено без даты» */
const keepsOutOfInbox = computed(() => (noDate.value || anytime.value) && !date.value)

/** markDone — «Выполнено»: сохраняем правки, останавливаем таймер этой задачи и закрываем её */
async function save(markDone = false) {
  tagInput.value?.flush()
  const t = task.value
  if (!t || !title.value.trim()) return
  if (needDays.value) return
  busy.value = true
  // у повторяющейся задачи без даты дата — первый день по правилу
  const due = date.value || (repeat.value ? firstDate() : null)
  const tpl = templateFrom(due) // время без даты не бывает, напоминание — только если есть время
  // запоминаем форму до сохранения: дальше данные перечитываются
  const changed = changedFields(t, tpl), wantRepeat = repeat.value, fields = { ...ruleFields.value }
  const r = rule.value
  if (markDone && isRunning.value) await app.stopTimer()
  await app.updateTask(t.id, { ...tpl, ...(app.showPriority ? { priority: priority.value } : {}), due_date: due, ...(app.deadlineReady ? { deadline: deadline.value || null } : {}), ...(app.eveningReady ? { evening: !!due && evening.value } : {}), ...(app.anytimeReady ? { anytime: !due && anytime.value } : {}), status: markDone || t.status === 'done' ? 'done' : due || keepsOutOfInbox.value ? 'planned' : 'inbox' })
  if (!app.error) {
    if (wantRepeat && !r) await app.attachRecurrence(t.id, { ...tpl, ...fields, ...(app.subtasksReady ? { subtasks: freshSubtasks() } : {}) })
    else if (!wantRepeat && r) await app.detachRecurrence(r.id, t.id)
    else if (wantRepeat && r) {
      const patch: RecurrencePatch = {}
      if (RULE_KEYS.some(k => !same(fields[k], r[k]))) Object.assign(patch, fields)
      Object.assign(patch, changed)
      if (Object.keys(patch).length) await app.updateRecurrence(r.id, patch, t.id)
    }
  }
  busy.value = false
  if (!app.error) app.closeTask()
}
/** Сделать привычкой: только у повторяющейся задачи со сферой */
async function toHabit() {
  const t = task.value; if (!t || !rule.value || !t.sphere_id) return
  const unsaved = formState() !== saved ? ' Несохранённые правки в карточке не перенесутся.' : ''
  if (!confirm(`Сделать «${t.title}» привычкой с тем же расписанием? Повтор и будущие задачи по нему удалятся${t.status === 'done' ? '' : ', эта задача тоже (если по ней не записано время)'}.${unsaved}`)) return
  busy.value = true
  const ok = await app.taskToHabit(t.id)
  busy.value = false
  if (ok) app.closeTask()
}
/** Удаление задачи по повтору: только эту или вместе с будущими */
const askDelete = ref(false)
/** Такие же задачи (то же название, не выполнены): можно удалить разом — например, остатки серии событий из Google */
const askDeleteSame = ref(false)
const sameTitle = computed(() => (task.value && !rule.value ? app.sameTitleTasks(task.value) : []))
async function removeWithSame(all: boolean) {
  const t = task.value; if (!t) return
  busy.value = true
  const ok = await app.removeTasks(all ? [t.id, ...sameTitle.value.map(x => x.id)] : [t.id])
  busy.value = false
  if (ok) app.closeTask()
}
const nextDate = computed(() => (task.value ? app.nextAfterRemoving(task.value) : null))
async function remove() {
  const t = task.value; if (!t) return
  if (rule.value) { askDelete.value = true; return }
  if (sameTitle.value.length) { askDeleteSame.value = true; return }
  if (confirm('Удалить задачу?') && await app.removeTask(t.id)) app.closeTask()
}
async function removeRepeating(all: boolean) {
  const t = task.value; if (!t) return
  busy.value = true
  const ok = all ? await app.removeOccurrenceAndRule(t) : await app.removeOccurrence(t)
  busy.value = false
  if (ok) app.closeTask()
}

// ---- Оформление карточки
function pickWhen(p: WhenPick) {
  anytime.value = !!p.anytime
  if (p.anytime) { date.value = ''; time.value = ''; remind.value = ''; remindTouched.value = true; noDate.value = false; evening.value = false; repeat.value = false; sheet.value = ''; return }
  if (p.someday) { date.value = ''; time.value = ''; remind.value = ''; remindTouched.value = true; noDate.value = true; evening.value = false; repeat.value = false }
  else if (!p.date) { resetDate(); evening.value = false; repeat.value = false }
  else { date.value = p.date; evening.value = p.evening; noDate.value = false }
  sheet.value = ''
}
const dayLabel = (d: string) => (d === app.today ? 'Сегодня' : d === app.addDays(app.today, 1) ? 'Завтра' : shortDate(d))
const whenLabel = computed(() => {
  if (date.value) return (date.value === app.today && evening.value ? 'Вечером' : dayLabel(date.value) + (evening.value ? ', вечером' : '')) + (time.value ? ` · ${time.value}` : '')
  return anytime.value ? 'В любое время' : noDate.value ? 'Когда-нибудь' : ''
})
const placeLabel = computed(() => {
  const s = app.sphereById(sphereId.value || null)
  const p = projectId.value ? app.projectById(projectId.value) : null
  return p ? p.name : s ? s.name : 'Без проекта'
})
function moveTo(sphere: string, project = '') { sphereId.value = sphere; projectId.value = project; addingProject.value = false; sheet.value = '' }
async function startChecklist() {
  showList.value = true
  await nextTick()
  document.querySelector<HTMLInputElement>('[data-test="subtask-add"]')?.focus()
}
function check() {
  const t = task.value; if (!t) return
  if (t.status === 'done') void app.toggleDone(t); else void save(true)
}
async function duplicate() {
  const t = task.value; if (!t) return
  const copy = await app.addTask({
    title: t.title, note: t.note, status: t.status === 'done' ? (t.due_date ? 'planned' : 'inbox') : t.status, sphere_id: t.sphere_id, project_id: t.project_id,
    due_date: t.due_date, start_time: t.start_time, estimate_minutes: t.estimate_minutes, remind_before_minutes: t.remind_before_minutes,
    tags: t.tags, budget: t.budget, complexity: t.complexity, subtasks: (t.subtasks ?? []).map(s => ({ ...s, done: false })), deadline: t.deadline, evening: t.evening, anytime: t.anytime,
  })
  if (copy) { app.showNotice('Задача продублирована'); app.closeTask() }
}
async function share() {
  const text = [title.value, note.value, ...(task.value?.subtasks ?? []).map(s => (s.done ? '✓ ' : '— ') + s.title)].filter(Boolean).join('\n')
  try {
    if (navigator.share) await navigator.share({ text })
    else { await navigator.clipboard.writeText(text); app.showNotice('Скопировано') }
  } catch { /* отменили отправку */ }
  sheet.value = ''
}
</script>

<template>
  <div v-if="task" class="fixed inset-0 z-30 flex items-end justify-center backdrop md:items-center" @pointerdown="bd.down" @click="bd.click">
    <form v-swipe-close="closeCard" class="flex max-h-[92vh] w-full max-w-md flex-col overflow-y-auto rounded-t-3xl bg-card md:rounded-3xl" data-test="task-card" @submit.prevent="save()">
      <div class="flex flex-col gap-3 px-5 pb-3 pt-5">
        <p v-if="app.error" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert" data-test="card-error">{{ app.error }}</p>
        <div class="flex items-start gap-3">
          <button type="button" class="mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-[1.5px]" :disabled="busy"
            :class="task.status === 'done' ? 'border-transparent bg-brand text-white' : 'border-mute/40'"
            :aria-label="task.status === 'done' ? 'Вернуть в работу' : 'Выполнено'" data-test="task-done" @click="check">
            <svg v-if="task.status === 'done'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
          </button>
          <div class="min-w-0 flex-1">
            <AutoTextarea v-model="title" single-line :maxlength="500" required placeholder="Название задачи" class="!rounded-none !border-0 !bg-transparent !p-0 !text-[17px] font-semibold !ring-0" @submit="save()" />
            <!-- Заметки растут, пока карточка помещается на экран; дальше текст прокручивается внутри поля -->
            <AutoTextarea v-model="note" class="mt-1 max-h-[30vh] !shrink !overflow-y-auto !rounded-none !border-0 !bg-transparent !p-0 !ring-0" :min-rows="1" placeholder="Заметки" data-test="task-note" />
          </div>
          <button type="button" class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-bg text-lg leading-none text-mute" aria-label="Закрыть" @click="bd.close">×</button>
        </div>

        <div class="flex flex-col gap-3 pl-[34px]">
          <SubtaskList v-if="app.subtasksReady && (showList || task.subtasks?.length)" :task="task" />

          <div v-if="whenLabel || deadline || repeat" class="flex flex-wrap gap-2">
            <button v-if="whenLabel" type="button" class="chip !py-1.5 !text-[13px]" data-test="when-chip" @click="sheet = 'when'">
              <span class="text-amber-500">{{ date === app.today ? (evening ? '☾' : '★') : '' }}</span>{{ whenLabel }}
            </button>
            <button v-if="deadline" type="button" class="chip !py-1.5 !text-[13px]" :class="deadline <= app.today && '!text-red-600'" data-test="deadline-chip" @click="sheet = 'deadline'">
              <Icon name="flag" :size="13" /> Дедлайн: {{ dayLabel(deadline) }}
            </button>
            <button v-if="repeat" type="button" class="chip !py-1.5 !text-[13px]" @click="sheet = 'when'"><Icon name="repeat" :size="13" /> Повтор</button>
          </div>
          <!-- Поле тегов всегда в разметке: перед сохранением из него забирают набранный тег -->
          <TagInput v-if="app.tagsReady" v-show="showTags || tags.length" ref="tagInput" v-model="tags" />

          <div class="flex justify-end gap-1 text-mute">
            <button type="button" class="grid h-9 w-9 place-items-center rounded-full hover:bg-accent-soft" aria-label="Когда" data-test="open-when" @click="sheet = 'when'"><Icon name="calendar" :size="19" /></button>
            <button v-if="app.tagsReady" type="button" class="grid h-9 w-9 place-items-center rounded-full hover:bg-accent-soft" aria-label="Теги" @click="showTags = !showTags"><Icon name="tag" :size="19" /></button>
            <button v-if="app.subtasksReady" type="button" class="grid h-9 w-9 place-items-center rounded-full hover:bg-accent-soft" aria-label="Чек-лист" @click="startChecklist"><Icon name="checklist" :size="19" /></button>
            <button v-if="app.deadlineReady" type="button" class="grid h-9 w-9 place-items-center rounded-full hover:bg-accent-soft" aria-label="Дедлайн" data-test="open-deadline" @click="sheet = 'deadline'"><Icon name="flag" :size="19" /></button>
          </div>
        </div>
      </div>

      <div class="safe-bottom sticky bottom-0 z-10 flex items-center justify-between border-t border-line bg-bg px-3 py-2" data-test="task-actions">
        <button type="button" class="flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-medium text-ink" data-test="open-move" @click="sheet = 'move'">
          <Icon name="folder" :size="17" class="text-accent" /> <span class="truncate">{{ placeLabel }}</span>
        </button>
        <button type="button" class="grid h-9 w-11 place-items-center rounded-xl text-mute" aria-label="Ещё" data-test="open-more" @click="sheet = 'more'"><Icon name="more" :size="20" /></button>
      </div>
    </form>

    <DateSheet v-if="sheet === 'when'" title="Когда" :date="date" :evening="evening" :someday="noDate" :anytime="anytime" :can-anytime="app.anytimeReady" :can-evening="app.eveningReady" @pick="pickWhen" @close="sheet = ''">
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
        <div data-test="task-repeat" class="space-y-2">
          <button type="button" class="chip py-1" :class="repeat && 'chip-on'" :aria-pressed="repeat" data-test="repeat-toggle" @click="toggleRepeat"><Icon name="repeat" :size="13" /> Повторять</button>
          <p v-if="!repeat && rule" class="text-xs text-mute">Повтор отключится: будущие задачи по нему удалятся, эта останется.</p>
          <HabitSchedule v-if="repeat" v-model="schedule" kind="task" :start-open="!rule" />
          <p v-if="rule && repeat" class="text-xs text-mute" data-test="repeat-note">Изменения полей задачи применятся и к следующим задачам повтора. Дату можно поменять только у этой.</p>
        </div>
      </div>
    </DateSheet>

    <DateSheet v-if="sheet === 'deadline'" title="Дедлайн" mode="deadline" :date="deadline" @pick="deadline = $event.date; sheet = ''" @close="sheet = ''" />

    <div v-if="sheet === 'move'" class="fixed inset-0 z-40 flex items-end justify-center bg-black/25 md:items-center" @click.self="sheet = ''">
      <div v-swipe-close="() => (sheet = '')" class="safe-bottom max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-4 md:rounded-3xl" role="dialog" aria-label="Переместить">
        <h3 class="mb-2 px-2 text-base font-bold">Переместить</h3>
        <button type="button" class="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-[15px]" :class="!sphereId && 'bg-accent-soft'" @click="moveTo('')">Без проекта</button>
        <template v-for="s in app.spheres" :key="s.id">
          <button type="button" class="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-[15px] font-semibold" :class="sphereId === s.id && !projectId && 'bg-accent-soft'" @click="moveTo(s.id)">
            <span class="h-3 w-3 rounded" :style="{ background: s.color }"></span>{{ s.name }}
          </button>
          <button v-for="p in app.projectsOf(s.id)" :key="p.id" type="button" class="flex w-full items-center gap-3 rounded-xl py-2.5 pl-8 pr-2 text-left text-[15px]" :class="projectId === p.id && 'bg-accent-soft'" @click="moveTo(s.id, p.id)">
            <span class="h-3.5 w-3.5 rounded-full border-2 border-mute/60"></span>{{ p.name }}
          </button>
        </template>
        <!-- Новый проект — в выбранной сфере -->
        <div v-if="sphereId" class="mt-2 flex gap-1.5 border-t border-line pt-3">
          <input v-model="newProject" class="input min-w-0 flex-1 !py-1.5 text-sm" maxlength="80" :placeholder="'Новый проект в сфере «' + (app.sphereById(sphereId)?.name ?? '') + '»'" aria-label="Новый проект" @keydown.enter.prevent="createProject" />
          <button type="button" class="btn-ghost shrink-0 !py-1.5" :disabled="!newProject.trim()" @click="createProject">Добавить</button>
        </div>
      </div>
    </div>

    <div v-if="sheet === 'more'" class="fixed inset-0 z-40 flex items-end justify-center bg-black/25 md:items-center" @click.self="sheet = ''">
      <div v-swipe-close="() => (sheet = '')" class="safe-bottom max-h-[85vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-card p-5 md:rounded-3xl" role="dialog" aria-label="Ещё">
        <div v-if="app.showPriority" class="flex items-center gap-2" role="group" aria-label="Приоритет" data-test="task-priority">
          <span class="text-xs text-mute">Приоритет</span>
          <button v-for="p in priorities" :key="p.v" type="button" class="h-6 w-6 rounded-full ring-offset-2" :class="[p.cls, priority === p.v && 'ring-2 ring-ink']"
            :aria-label="'Приоритет: ' + p.label.toLowerCase()" :aria-pressed="priority === p.v" :title="p.label" @click="priority = priority === p.v ? null : p.v"></button>
        </div>
        <div>
          <div class="mb-1 text-xs text-mute">Займёт, минут</div>
          <div class="flex flex-wrap items-center gap-1.5">
            <EstimateInput v-model="estimate" width="!w-20 !px-2" />
            <button v-for="p in presets" :key="p" type="button" class="chip px-2.5 py-1.5" :class="estimate === p && 'chip-on'" @click="estimate = estimate === p ? DEFAULT_ESTIMATE : p">{{ p }}</button>
            <button v-if="estimate" type="button" class="px-1 text-base leading-none text-mute" aria-label="Без оценки времени" @click="estimate = null">×</button>
          </div>
        </div>
        <div v-if="app.showComplexity" class="flex flex-wrap items-center gap-2 text-xs text-mute">
          <span>Сложность</span>
          <ComplexityPicker v-model="complexity" labels />
        </div>
        <label v-if="app.showBudget" class="flex items-center gap-2 text-xs text-mute" data-test="task-budget">Бюджет
          <input v-model.number="budget" type="number" min="0" step="0.01" inputmode="decimal" class="input !w-28 !px-2 !py-1.5 text-sm" placeholder="BYN" aria-label="Бюджет задачи, BYN" />
        </label>
        <div class="flex flex-wrap items-center gap-2 text-xs text-mute">
          <button v-if="task.status !== 'done'" type="button" class="chip py-1" :class="isRunning && 'chip-on'" @click="isRunning ? app.stopTimer() : app.startTimer({ task_id: task.id })">
            <Icon :name="isRunning ? 'stop' : 'play'" :size="12" /> {{ isRunning ? 'Стоп' : 'Таймер' }}
          </button>
          <button type="button" class="chip py-1" @click="sheet = ''; app.openEditor({ task_id: task.id }, task.title)"><Icon name="timer" :size="13" /> Время</button>
          <a v-if="task.obsidian_link?.startsWith('obsidian://')" :href="task.obsidian_link" class="chip py-1" data-test="open-obsidian"><Icon name="note" :size="13" /> Заметка в Obsidian</a>
          <button v-if="rule && repeat" type="button" class="chip py-1" :disabled="busy || !task.sphere_id" data-test="task-to-habit" @click="toHabit">Сделать привычкой</button>
          <span v-if="spent > 0" data-test="task-spent">потрачено {{ fmtSec(spent) }}</span>
        </div>
        <div v-if="postpones.length" class="text-xs" data-test="postpones">
          <button type="button" class="font-semibold" :class="postpones.length > POSTPONE_ALERT ? 'text-red-600' : 'text-mute'" :aria-expanded="showPostpones" @click="showPostpones = !showPostpones">
            <Icon name="postpone" :size="13" /> Переносили {{ postpones.length }} {{ timesWord(postpones.length) }} {{ showPostpones ? '▴' : '▾' }}
          </button>
          <ul v-if="showPostpones" class="mt-1 space-y-0.5 text-mute">
            <li v-for="(x, i) in postpones" :key="i">{{ x.from ? shortDate(x.from) : 'без даты' }} → {{ shortDate(x.to) }} <span class="opacity-70">· перенесено {{ atDay(x.at) }}</span></li>
          </ul>
        </div>
        <div class="border-t border-line pt-2">
        <!-- Задача по повтору: удалить только её или вместе с будущими -->
        <div v-if="askDelete" class="mb-2 space-y-2 rounded-xl border border-line bg-card/70 p-3" role="group" aria-label="Что удалить" data-test="delete-choice">
          <p class="text-sm font-semibold">Это повторяющаяся задача. Что удалить?</p>
          <button type="button" class="btn-ghost w-full" :disabled="busy" data-test="delete-one" @click="removeRepeating(false)">Только эту</button>
          <p v-if="nextDate" class="text-xs text-mute" data-test="delete-next">Следующая появится {{ shortDate(nextDate) }}.</p>
          <button type="button" class="btn-ghost w-full !text-red-700" :disabled="busy" data-test="delete-all" @click="removeRepeating(true)">Эту и все будущие</button>
          <p class="text-xs text-mute">Выполненные задачи и задачи с записанным временем останутся.</p>
          <button type="button" class="w-full text-sm font-semibold text-mute" :disabled="busy" data-test="delete-cancel" @click="askDelete = false">Отмена</button>
        </div>
        <div v-if="askDeleteSame" class="mb-2 space-y-2 rounded-xl border border-line bg-card/70 p-3" role="group" aria-label="Что удалить" data-test="delete-same-choice">
          <p class="text-sm font-semibold">Есть ещё {{ sameTitle.length }} невыполненных задач «{{ task.title }}». Удалить и их?</p>
          <button type="button" class="btn-ghost w-full" :disabled="busy" data-test="delete-only-this" @click="removeWithSame(false)">Только эту</button>
          <button type="button" class="btn-ghost w-full !text-red-700" :disabled="busy" data-test="delete-same-all" @click="removeWithSame(true)">Эту и ещё {{ sameTitle.length }}</button>
          <p class="text-xs text-mute">Выполненные, повторяющиеся и связанные с Google Календарём задачи останутся.</p>
          <button type="button" class="w-full text-sm font-semibold text-mute" :disabled="busy" @click="askDeleteSame = false">Отмена</button>
        </div>
          <button type="button" class="block w-full rounded-xl px-2 py-2.5 text-left text-[15px]" data-test="task-duplicate" @click="duplicate">Дублировать</button>
          <button type="button" class="block w-full rounded-xl px-2 py-2.5 text-left text-[15px]" @click="share">Поделиться</button>
          <button type="button" class="block w-full rounded-xl px-2 py-2.5 text-left text-[15px] text-red-700" data-test="task-remove" @click="remove">Удалить</button>
        </div>
      </div>
    </div>
  </div>
</template>
