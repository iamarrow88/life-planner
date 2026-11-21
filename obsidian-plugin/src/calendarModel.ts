// Модель календаря без Obsidian и сети: какие дни показать, в какие дни попадает событие, подписи времени.
import { addDays, weekStart, ymd } from './format.ts'

/** Событие Google в том виде, в котором его отдаёт функция google-sync (action: 'events') */
export interface CalEvent {
  id: string
  calendar_id: string
  title: string
  all_day: boolean
  /** Целый день — даты ГГГГ-ММ-ДД, конец не включается (как в Google); иначе — время ISO */
  start: string
  end: string
  location: string | null
  url: string | null
}

export type CalMode = 'month' | 'week' | 'list'
export const LIST_DAYS = 14

/** Дни на экране: месяц — 6 недель с понедельника, неделя — 7 дней, список — 14 дней от выбранного */
export function visibleDays(mode: CalMode, anchor: string): string[] {
  if (mode === 'list') return Array.from({ length: LIST_DAYS }, (_, i) => addDays(anchor, i))
  if (mode === 'week') { const w = weekStart(anchor); return Array.from({ length: 7 }, (_, i) => addDays(w, i)) }
  const first = weekStart(anchor.slice(0, 8) + '01')
  return Array.from({ length: 42 }, (_, i) => addDays(first, i))
}

/** Период запроса к Google: от начала первого дня до начала дня после последнего (по местному времени) */
export function rangeOf(days: string[]): { timeMin: string; timeMax: string } {
  const [y, m, d] = days[0].split('-').map(Number)
  const [y2, m2, d2] = days[days.length - 1].split('-').map(Number)
  return { timeMin: new Date(y, m - 1, d).toISOString(), timeMax: new Date(y2, m2 - 1, d2 + 1).toISOString() }
}

/** Дни, на которые приходится событие (многодневное — на каждый день) */
export function eventDays(e: CalEvent): string[] {
  let from: string, to: string
  if (e.all_day) { from = e.start; to = addDays(e.end, -1) }
  else {
    from = ymd(new Date(e.start))
    // событие до полуночи ровно не залезает на следующий день
    const end = new Date(Math.max(Date.parse(e.start), Date.parse(e.end) - 1))
    to = ymd(end)
  }
  if (to < from) to = from
  const out: string[] = []
  for (let d = from; d <= to && out.length < 366; d = addDays(d, 1)) out.push(d)
  return out
}

/** События по дням: сначала на целый день, потом по времени начала */
export function eventsByDay(events: CalEvent[], days: string[]): Map<string, CalEvent[]> {
  const wanted = new Set(days), out = new Map<string, CalEvent[]>(days.map(d => [d, []]))
  for (const e of events) for (const d of eventDays(e)) if (wanted.has(d)) out.get(d)!.push(e)
  for (const list of out.values()) list.sort((a, b) => Number(b.all_day) - Number(a.all_day) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title))
  return out
}

const hhmm = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** Подпись времени события в этот день: '' — на целый день; «10:00–11:30»; продолжение многодневного — «…–11:30» / «весь день» */
export function timeLabel(e: CalEvent, day: string, withEnd = true): string {
  if (e.all_day) return ''
  const startDay = ymd(new Date(e.start)), endDay = ymd(new Date(Date.parse(e.end) - 1))
  const s = startDay === day ? hhmm(e.start) : '…'
  if (!withEnd) return s === '…' ? '…' : s
  const f = endDay === day ? hhmm(e.end) : '…'
  return s === '…' && f === '…' ? 'весь день' : `${s}–${f}`
}

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
export const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']
export const weekdayOf = (day: string) => WEEKDAYS[(new Date(day + 'T00:00:00').getDay() + 6) % 7]
export const shortDay = (day: string) => `${Number(day.slice(8))} ${MONTHS_GEN[Number(day.slice(5, 7)) - 1]}`

/** Заголовок над календарём */
export function titleOf(mode: CalMode, anchor: string, days: string[]): string {
  if (mode === 'month') return `${MONTHS[Number(anchor.slice(5, 7)) - 1]} ${anchor.slice(0, 4)}`
  return `${shortDay(days[0])} – ${shortDay(days[days.length - 1])}`
}

/** Куда листать: месяц — на месяц, неделя — на 7 дней, список — на 14 */
export function shiftAnchor(mode: CalMode, anchor: string, dir: -1 | 1): string {
  if (mode === 'month') {
    const [y, m] = anchor.split('-').map(Number)
    return ymd(new Date(y, m - 1 + dir, 1))
  }
  return addDays(anchor, dir * (mode === 'week' ? 7 : LIST_DAYS))
}

// ---------- Параметры блока ```kola-calendar``` ----------
//   вид: месяц | неделя | список        календари: Личный, Работа        задачи: да | нет
// Без «календари» — те, что выбраны в самом календаре (галочки запоминаются).

export interface CalendarBlockOptions { mode?: CalMode; calendars?: string[]; showTasks?: boolean; unknown: string[] }

const MODES: Record<string, CalMode> = { 'месяц': 'month', month: 'month', 'неделя': 'week', week: 'week', 'список': 'list', list: 'list', agenda: 'list' }

export function parseCalendarBlock(source: string): CalendarBlockOptions {
  const o: CalendarBlockOptions = { unknown: [] }
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('//')) continue
    const m = line.match(/^([^:]+):\s*(.*)$/)
    const key = m?.[1].trim().toLowerCase(), value = m?.[2].trim() ?? ''
    if ((key === 'вид' || key === 'view') && MODES[value.toLowerCase()]) o.mode = MODES[value.toLowerCase()]
    else if ((key === 'календари' || key === 'calendars') && value) o.calendars = value.split(/\s*[,;]\s*/).filter(Boolean)
    else if (key === 'задачи' || key === 'tasks') o.showTasks = /^(да|yes|true|1|показать)$/i.test(value)
    else o.unknown.push(line)
  }
  return o
}
