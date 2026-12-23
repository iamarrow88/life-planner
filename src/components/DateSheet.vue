<script lang="ts">
/** Что выбрали: date '' и someday false — убрать дату */
export interface WhenPick { date: string; evening: boolean; someday: boolean; anytime?: boolean }
</script>
<script setup lang="ts">
import { vSwipeClose } from '../lib/swipeClose'
import { computed, ref } from 'vue'
import { useApp } from '../stores/app'
import Icon from './Icon.vue'

/** Панель выбора даты: «Сегодня», «Вечером», «Завтра», календарь, «Когда-нибудь». В режиме deadline — только календарь */
const props = withDefaults(defineProps<{ title: string; subtitle?: string; date: string; evening?: boolean; someday?: boolean; anytime?: boolean; canAnytime?: boolean; mode?: 'when' | 'deadline'; canEvening?: boolean }>(), { mode: 'when' })
const emit = defineEmits<{ pick: [WhenPick]; close: [] }>()
const app = useApp()
const tomorrow = computed(() => app.addDays(app.today, 1))
const pick = (date: string, evening = false, someday = false, anytime = false) => emit('pick', { date, evening, someday, anytime })

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const month = ref((props.date || app.today).slice(0, 7))
const monthTitle = computed(() => { const [y, m] = month.value.split('-').map(Number); return `${MONTHS[m - 1]} ${y}` })
function shift(n: number) {
  const [y, m] = month.value.split('-').map(Number)
  month.value = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
/** Дни месяца, неделя с понедельника; '' — пустые клетки до первого числа */
const cells = computed(() => {
  const [y, m] = month.value.split('-').map(Number)
  const skip = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [...Array<string>(skip).fill(''), ...Array.from({ length: count }, (_, i) => `${month.value}-${String(i + 1).padStart(2, '0')}`)]
})
const row = 'flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-[15px]'
</script>

<template>
  <div class="fixed inset-0 z-40 flex items-end justify-center bg-black/25 md:items-center" data-test="date-sheet" @click.self="emit('close')">
    <div v-swipe-close="() => emit('close')" role="dialog" :aria-label="title" class="safe-bottom max-h-[90vh] w-full max-w-md space-y-2 overflow-y-auto rounded-t-3xl bg-card p-4 md:rounded-3xl">
      <div class="flex items-start justify-between gap-3 px-2">
        <div class="min-w-0">
          <h3 class="text-base font-bold">{{ title }}</h3>
          <p v-if="subtitle" class="truncate text-sm text-mute">{{ subtitle }}</p>
        </div>
        <button type="button" class="text-sm font-semibold text-accent" @click="emit('close')">Готово</button>
      </div>
      <div v-if="mode === 'when'">
        <button type="button" :class="[row, date === app.today && !evening && 'bg-accent-soft']" data-test="when-today" @click="pick(app.today)"><span class="w-5 text-center text-amber-500">★</span>Сегодня</button>
        <button v-if="canEvening" type="button" :class="[row, date === app.today && evening && 'bg-accent-soft']" data-test="when-evening" @click="pick(app.today, true)"><span class="w-5 text-center text-accent">☾</span>Вечером</button>
        <button type="button" :class="[row, date === tomorrow && 'bg-accent-soft']" data-test="when-tomorrow" @click="pick(tomorrow)"><span class="w-5 text-center text-accent-pink">→</span>Завтра</button>
      </div>
      <div class="px-1">
        <div class="mb-1 flex items-center justify-between">
          <span class="px-1 text-sm font-semibold">{{ monthTitle }}</span>
          <span>
            <button type="button" class="h-9 w-9 text-lg text-mute" aria-label="Предыдущий месяц" @click="shift(-1)">‹</button>
            <button type="button" class="h-9 w-9 text-lg text-mute" aria-label="Следующий месяц" @click="shift(1)">›</button>
          </span>
        </div>
        <div class="grid grid-cols-7 place-items-center gap-y-0.5 text-sm">
          <span v-for="d in ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']" :key="d" class="text-[11px] text-mute">{{ d }}</span>
          <template v-for="(d, i) in cells" :key="d || 'e' + i">
            <span v-if="!d"></span>
            <button v-else type="button" class="grid h-9 w-9 place-items-center rounded-full" :data-date="d"
              :class="[d === date ? 'bg-brand font-semibold text-white' : d === app.today ? 'border border-accent text-accent' : d < app.today ? 'text-mute/50' : '']"
              @click="pick(d, d === date && evening)">{{ Number(d.slice(8)) }}</button>
          </template>
        </div>
      </div>
      <button v-if="mode === 'when' && canAnytime" type="button" :class="[row, anytime && !date && 'bg-accent-soft']" data-test="when-anytime" @click="pick('', false, false, true)"><span class="w-5 text-center text-teal-500">≡</span>В любое время</button>
      <button v-if="mode === 'when'" type="button" :class="[row, someday && !date && 'bg-accent-soft']" data-test="no-date" @click="pick('', false, true)"><span class="w-5 text-center">▣</span>Когда-нибудь</button>
      <slot />
      <button v-if="date || someday || anytime" type="button" :class="[row, 'text-red-600']" data-test="when-clear" @click="pick('')"><Icon :name="mode === 'deadline' ? 'flag' : 'calendar'" :size="18" />{{ mode === 'deadline' ? 'Убрать дедлайн' : 'Убрать дату' }}</button>
    </div>
  </div>
</template>
