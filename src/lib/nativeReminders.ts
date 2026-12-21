// Напоминания в приложении для телефона (Capacitor): ставятся в сам телефон через системные уведомления,
// поэтому приходят без интернета и без сервера. Правила те же, что у серверных push (planner_push.sql, planner_habit_push.sql):
//   * задача: (дата + время начала) − «напомнить за»; текст «Начало в 18:30» или «Пора начинать · 18:30»
//     (без «через N мин»: уведомление может провисеть в шторке часами, и относительное время станет неправдой);
//   * привычка со временем (таблетки): в remind_at в дни окна активности, если сегодня ещё не отмечена; текст «Пора · 09:00»;
//   * таймер: раз в 40 минут «Всё ещё занимаешься этим?», после 3 часов — «Возможно, ты забыла его выключить»;
//   * итог недели: в воскресенье в 19:00, если итог этой недели не завершён.
// Расписание пересобирается при каждом изменении данных и при сворачивании приложения: всё старое снимается
// (в том числе то, что ставили в прошлый раз, и напоминания уже сделанного) и ставится заново на 7 дней вперёд (обычно обновляется только то, что изменилось).
// Заодно из шторки убираются уведомления, которые больше не актуальны: задачу выполнили, перенесли или удалили, таймер остановили.
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import type { PostponeKind } from '../stores/app'
import type { Habit, Task, TimeEntry } from '../types'
import { addDays, fmtMinutes, hhmm, weekStart } from './time'
import { FORGOTTEN_MINUTES, NUDGE_MINUTES } from '../stores/app'

const DAYS_AHEAD = 7
/** Сколько ближайших напоминаний держим в системе (Android не любит сотни будильников) */
const MAX_SCHEDULED = 150
/** Полная пересборка (снять всё и поставить заново) — не чаще, чем раз в столько; между ними меняем только то, что изменилось */
const FULL_EVERY_MS = 6 * 3600_000
const CHANNEL = 'reminders'
/** Кнопки у напоминания о задаче. Android показывает не больше трёх, поэтому остальные варианты переноса — в «Перенести…» */
const TASK_ACTIONS = 'task'
export const ACTION_DONE = 'done', ACTION_POSTPONE = 'postpone'
export const ACTION_TOMORROW: PostponeKind = 'tomorrow'
const REVIEW_WEEKDAY = 0, REVIEW_TIME = '19:00' // как по умолчанию на сервере: воскресенье, 19:00

export interface ReminderInput {
  today: string
  tasks: Task[]
  habits: Habit[]
  running: TimeEntry | null
  runningTitle: string
  habitActiveOn: (h: Habit, day: string) => boolean
  habitIsDone: (h: Habit) => boolean
  reviewDone: boolean
}

/** id 1–99 — служебные (тестовые уведомления): пересборка расписания их не трогает */
const RESERVED_IDS = 100
/** id уведомления — 31-битное число из строкового ключа (задача, привычка+день…), не меньше RESERVED_IDS */
function idOf(key: string): number {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0
  return RESERVED_IDS + ((h & 0x7fffffff) % (0x7fffffff - RESERVED_IDS))
}
const at = (day: string, time: string) => new Date(`${day}T${time.length === 5 ? time + ':00' : time}`)

/** Все напоминания по текущим данным: и те, что ещё впереди, и те, чьё время уже прошло */
function collect(i: ReminderInput): LocalNotificationSchema[] {
  const out: LocalNotificationSchema[] = []
  const push = (key: string, when: Date, title: string, body: string, url = '/today', taskId?: string) => {
    out.push({
      id: idOf(key), title, body, schedule: { at: when, allowWhileIdle: true }, channelId: CHANNEL, extra: { url, taskId }, smallIcon: 'ic_stat_kola',
      ...(taskId ? { actionTypeId: TASK_ACTIONS } : {}),
    })
  }
  const last = addDays(i.today, DAYS_AHEAD)

  for (const t of i.tasks) {
    if (t.status === 'done' || !t.due_date || !t.start_time || t.remind_before_minutes == null) continue
    if (t.due_date > last) continue // просроченная и не выполненная остаётся: её уведомление ещё актуально
    const start = at(t.due_date, t.start_time)
    const before = t.remind_before_minutes
    push('task:' + t.id, new Date(start.getTime() - before * 60000), t.title, before > 0 ? `Начало в ${hhmm(t.start_time)}` : `Пора начинать · ${hhmm(t.start_time)}`, '/today', t.id)
  }

  for (const h of i.habits) {
    if (!h.remind_at) continue
    for (let d = i.today; d <= last; d = addDays(d, 1)) {
      if (!i.habitActiveOn(h, d)) continue
      if (d === i.today && i.habitIsDone(h)) continue
      push(`habit:${h.id}:${d}`, at(d, h.remind_at), h.name, `Пора · ${hhmm(h.remind_at)}`)
    }
  }

  if (i.running) {
    const start = new Date(i.running.started_at).getTime()
    for (let m = NUDGE_MINUTES; m < FORGOTTEN_MINUTES; m += NUDGE_MINUTES)
      push(`timer:${i.running.id}:${m}`, new Date(start + m * 60000), i.runningTitle, `Таймер идёт ${fmtMinutes(m)}. Всё ещё занимаешься этим?`)
    push(`timer:${i.running.id}:forgot`, new Date(start + FORGOTTEN_MINUTES * 60000), i.runningTitle, `Таймер идёт уже ${fmtMinutes(FORGOTTEN_MINUTES)}. Возможно, ты забыла его выключить.`)
  }

  // итог недели: ближайшее воскресенье этой недели (и следующей — на случай, если эта уже прошла)
  for (const ws of [weekStart(i.today), addDays(weekStart(i.today), 7)]) {
    if (ws === weekStart(i.today) && i.reviewDone) continue
    const sunday = addDays(ws, (REVIEW_WEEKDAY + 6) % 7)
    push('review:' + ws, at(sunday, REVIEW_TIME), 'Итог недели', 'Неделя заканчивается — время подвести итог и спланировать следующую.', '/review')
  }
  return out
}

/**
 * id напоминаний, которые точно не должны прийти: у выполненных задач и у привычек, уже отмеченных сегодня.
 * Их снимаем явно, даже если плагин уведомлений о них «забыл» (после перезапуска приложения или телефона).
 */
export function doneIds(i: ReminderInput): number[] {
  const ids: number[] = []
  for (const t of i.tasks) if (t.status === 'done' && t.remind_before_minutes != null) ids.push(idOf('task:' + t.id))
  for (const h of i.habits) if (h.remind_at && i.habitIsDone(h)) ids.push(idOf(`habit:${h.id}:${i.today}`))
  return ids
}

/** Напоминания, которые должны стоять сейчас (только в будущем) */
export function plan(i: ReminderInput, now = Date.now()): LocalNotificationSchema[] {
  return collect(i).filter(n => +n.schedule!.at! > now)
}

/**
 * Какие из показанных уведомлений убрать. Актуально только то, что данные породили бы и сейчас: тот же id, время уже прошло, тот же текст
 * (в тексте есть время начала — значит, задачу не передвинули). Служебные id и уведомления без текста не трогаем.
 */
export function staleDelivered(delivered: { id: number; body?: string }[], i: ReminderInput, now = Date.now()): number[] {
  const actual = new Map(collect(i).filter(n => +n.schedule!.at! <= now).map(n => [n.id, n.body]))
  return delivered.filter(n => n.id >= RESERVED_IDS && (!actual.has(n.id) || (!!n.body && n.body !== actual.get(n.id)))).map(n => n.id)
}

/** id, поставленные прошлой пересборкой: снимаем и их — список плагина (getPending) бывает неполным */
const SCHEDULED_KEY = 'kola-reminder-ids'
function lastScheduled(): number[] {
  try { const v = JSON.parse(localStorage.getItem(SCHEDULED_KEY) ?? '[]'); return Array.isArray(v) ? v.filter(n => Number.isInteger(n) && n >= RESERVED_IDS) : [] } catch { return [] }
}
function rememberScheduled(ids: number[]) { try { localStorage.setItem(SCHEDULED_KEY, JSON.stringify(ids)) } catch { /* не страшно */ } }

/** Что поставлено в прошлый раз: id → «время|заголовок|текст». По нему видно, что изменилось, и пересобирать всё не нужно */
const STATE_KEY = 'kola-reminder-state'
interface RState { t: number; s: Record<string, string> }
const sigOf = (n: LocalNotificationSchema) => `${+n.schedule!.at!}|${n.title}|${n.body}`
function loadState(): RState | null {
  try { const v = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null'); return v && typeof v.t === 'number' && v.s ? v : null } catch { return null }
}
function saveState(t: number, top: LocalNotificationSchema[]) {
  try { localStorage.setItem(STATE_KEY, JSON.stringify({ t, s: Object.fromEntries(top.map(n => [n.id, sigOf(n)])) })) } catch { /* не страшно */ }
}

let channelReady = false
async function ensureChannel() {
  if (channelReady) return
  await LocalNotifications.createChannel({ id: CHANNEL, name: 'Напоминания', description: 'Задачи, таблетки, таймер и итог недели', importance: 4, visibility: 1, vibration: true })
  await LocalNotifications.registerActionTypes({ types: [{
    id: TASK_ACTIONS,
    actions: [{ id: ACTION_DONE, title: 'Выполнить' }, { id: ACTION_TOMORROW, title: 'Завтра' }, { id: ACTION_POSTPONE, title: 'Перенести…' }],
  }] })
  channelReady = true
}

/** Снять все поставленные напоминания и поставить заново по текущим данным. dataFresh — данные загружены полностью: только тогда можно убирать уведомления из шторки */
async function fullSync(i: ReminderInput, dataFresh: boolean): Promise<number> {
  const perm = await LocalNotifications.checkPermissions()
  if (perm.display !== 'granted') return 0
  await ensureChannel()
  const pending = await LocalNotifications.getPending()
  // снимаем только свои напоминания (тестовое уведомление, поставленное секунду назад, должно дойти):
  // то, что видит плагин, то, что ставили в прошлый раз, и напоминания уже сделанного
  const cancelIds = new Set([...pending.notifications.map(n => n.id).filter(id => id >= RESERVED_IDS), ...lastScheduled(), ...doneIds(i)])
  if (cancelIds.size) await LocalNotifications.cancel({ notifications: [...cancelIds].map(id => ({ id })) })
  const list = plan(i)
  // Android держит не больше ~500 будущих будильников на приложение — берём ближайшие
  list.sort((a, b) => +a.schedule!.at! - +b.schedule!.at!)
  const top = list.slice(0, MAX_SCHEDULED)
  if (top.length) await LocalNotifications.schedule({ notifications: top })
  rememberScheduled(top.map(n => n.id))
  saveState(Date.now(), top)
  if (dataFresh) {
    const { notifications } = await LocalNotifications.getDeliveredNotifications()
    // время берём после запроса к шторке: всё, что в ней уже есть, сработало раньше этого момента
    const stale = staleDelivered(notifications, i)
    if (stale.length) await LocalNotifications.removeDeliveredNotificationsById({ ids: stale })
  }
  return top.length
}

/**
 * Обновить напоминания. Обычно — только разница с прошлым разом (отменить изменившиеся, поставить новые): это быстро.
 * Раз в несколько часов (и при первом запуске) — полная пересборка на случай, если система что-то потеряла.
 * dataFresh — данные загружены полностью: только тогда можно убирать уведомления из шторки.
 */
export async function syncReminders(i: ReminderInput, dataFresh: boolean): Promise<number> {
  const prev = loadState()
  if (!prev || Date.now() - prev.t > FULL_EVERY_MS) return fullSync(i, dataFresh)
  const perm = await LocalNotifications.checkPermissions()
  if (perm.display !== 'granted') return 0
  await ensureChannel()
  const now = Date.now()
  const top = plan(i, now).sort((a, b) => +a.schedule!.at! - +b.schedule!.at!).slice(0, MAX_SCHEDULED)
  const want = new Map(top.map(n => [n.id, sigOf(n)]))
  const cancel = new Set<number>(doneIds(i).filter(id => String(id) in prev.s))
  for (const [k, sig] of Object.entries(prev.s)) {
    const id = Number(k)
    if (want.has(id)) { if (want.get(id) !== sig) cancel.add(id) }
    else if (Number(sig.split('|')[0]) > now) cancel.add(id) // ещё не сработавшее, но уже не нужное; сработавшие не трогаем
  }
  const add = top.filter(n => prev.s[n.id] !== want.get(n.id))
  if (cancel.size) await LocalNotifications.cancel({ notifications: [...cancel].map(id => ({ id })) })
  if (add.length) await LocalNotifications.schedule({ notifications: add })
  saveState(prev.t, top)
  if (dataFresh) {
    const { notifications } = await LocalNotifications.getDeliveredNotifications()
    const stale = staleDelivered(notifications, i)
    if (stale.length) await LocalNotifications.removeDeliveredNotificationsById({ ids: stale })
  }
  return top.length
}

export type NativeNotifyState = 'granted' | 'denied' | 'prompt'
export async function notifyState(): Promise<NativeNotifyState> {
  const p = await LocalNotifications.checkPermissions()
  return p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'prompt'
}
export async function requestNotify(): Promise<NativeNotifyState> {
  const p = await LocalNotifications.requestPermissions()
  return p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'prompt'
}
/** Android 12+: «точные будильники» — без них напоминание может прийти с опозданием на несколько минут */
export async function exactAlarmsOn(): Promise<boolean> {
  try { return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted' } catch { return true }
}
export async function openExactAlarmSettings(): Promise<boolean> {
  try { return (await LocalNotifications.changeExactNotificationSetting()).exact_alarm === 'granted' } catch { return true }
}
/**
 * Проверка: delay = 0 — уведомление сразу (проверяет разрешение и канал),
 * delay > 0 — через будильник, как настоящие напоминания (проверяет, что телефон не откладывает их)
 */
export async function testNotification(delaySec = 0): Promise<void> {
  await ensureChannel()
  const n: LocalNotificationSchema = { id: delaySec ? 2 : 1, title: 'KolaApp', body: delaySec ? `Напоминание через ${delaySec} секунд пришло вовремя` : 'Так будут выглядеть напоминания', channelId: CHANNEL, smallIcon: 'ic_stat_kola', extra: { url: '/more' } }
  if (delaySec) n.schedule = { at: new Date(Date.now() + delaySec * 1000), allowWhileIdle: true }
  await LocalNotifications.schedule({ notifications: [n] })
}

/** Что мешает уведомлениям: для подсказки в «Ещё» */
export interface NotifyDiagnostics { permission: string; exact: boolean; channel: 'ok' | 'muted' | 'missing'; pending: number }
export async function diagnostics(): Promise<NotifyDiagnostics> {
  const permission = (await LocalNotifications.checkPermissions()).display
  const exact = await exactAlarmsOn()
  const ch = (await LocalNotifications.listChannels().catch(() => ({ channels: [] }))).channels.find(c => c.id === CHANNEL)
  // важность канала можно понизить в настройках Android: 0 — выключен, 1–2 — без звука и без всплывания
  const channel = !ch ? 'missing' : (ch.importance ?? 3) < 3 ? 'muted' : 'ok'
  const pending = (await LocalNotifications.getPending()).notifications.length
  return { permission, exact, channel, pending }
}
