// Проверки модели календаря и преобразования событий Google (серверная функция google-sync/view.ts)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { visibleDays, rangeOf, eventDays, eventsByDay, timeLabel, titleOf, shiftAnchor, type CalEvent } from '../src/calendarModel.ts'
import { toViewEvent, checkRange } from '../../supabase/functions/google-sync/view.ts'

// время по местному часовому поясу — как его видит пользователь
const at = (d: string, h: number, m = 0) => { const [y, mo, da] = d.split('-').map(Number); return new Date(y, mo - 1, da, h, m).toISOString() }
const ev = (p: Partial<CalEvent>): CalEvent => ({ id: 'e', calendar_id: 'c', title: 'Событие', all_day: false, start: at('2026-11-21', 10), end: at('2026-11-21', 11), location: null, url: null, ...p })

test('дни на экране: месяц с понедельника, неделя, список', () => {
  const month = visibleDays('month', '2026-11-21')
  assert.equal(month.length, 42); assert.equal(month[0], '2026-10-26'); assert.equal(month[41], '2026-12-06')
  assert.deepEqual(visibleDays('week', '2026-11-21'), ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'])
  const list = visibleDays('list', '2026-11-21'); assert.equal(list.length, 14); assert.equal(list[13], '2026-12-04')
})

test('период запроса: от начала первого дня до начала дня после последнего', () => {
  const r = rangeOf(['2026-11-16', '2026-11-22'])
  assert.equal(r.timeMin, new Date(2026, 10, 16).toISOString()); assert.equal(r.timeMax, new Date(2026, 10, 23).toISOString())
})

test('дни события: обычное, до полуночи, многодневное, на целый день', () => {
  assert.deepEqual(eventDays(ev({})), ['2026-11-21'])
  assert.deepEqual(eventDays(ev({ start: at('2026-11-21', 23), end: at('2026-11-22', 0) })), ['2026-11-21'])
  assert.deepEqual(eventDays(ev({ start: at('2026-11-21', 22), end: at('2026-11-23', 9) })), ['2026-11-21', '2026-11-22', '2026-11-23'])
  assert.deepEqual(eventDays(ev({ all_day: true, start: '2026-11-21', end: '2026-11-22' })), ['2026-11-21'])
  assert.deepEqual(eventDays(ev({ all_day: true, start: '2026-11-21', end: '2026-11-24' })), ['2026-11-21', '2026-11-22', '2026-11-23'])
})

test('события по дням: сначала на целый день, потом по времени', () => {
  const days = ['2026-11-21', '2026-11-22']
  const m = eventsByDay([
    ev({ id: 'late', title: 'Поздно', start: at('2026-11-21', 18), end: at('2026-11-21', 19) }),
    ev({ id: 'early', title: 'Рано', start: at('2026-11-21', 8), end: at('2026-11-21', 9) }),
    ev({ id: 'all', title: 'Весь день', all_day: true, start: '2026-11-21', end: '2026-11-23' }),
    ev({ id: 'out', title: 'Вне экрана', start: at('2026-12-01', 8), end: at('2026-12-01', 9) }),
  ], days)
  assert.deepEqual(m.get('2026-11-21')!.map(e => e.id), ['all', 'early', 'late'])
  assert.deepEqual(m.get('2026-11-22')!.map(e => e.id), ['all'])
})

test('подписи времени', () => {
  assert.equal(timeLabel(ev({}), '2026-11-21'), '10:00–11:00')
  assert.equal(timeLabel(ev({}), '2026-11-21', false), '10:00')
  const long = ev({ start: at('2026-11-21', 22), end: at('2026-11-23', 9, 30) })
  assert.equal(timeLabel(long, '2026-11-21'), '22:00–…'); assert.equal(timeLabel(long, '2026-11-22'), 'весь день'); assert.equal(timeLabel(long, '2026-11-23'), '…–09:30')
  assert.equal(timeLabel(ev({ all_day: true, start: '2026-11-21', end: '2026-11-22' }), '2026-11-21'), '')
})

test('заголовок и листание', () => {
  assert.equal(titleOf('month', '2026-11-21', []), 'Ноябрь 2026')
  assert.equal(titleOf('week', '2026-11-21', visibleDays('week', '2026-11-21')), '16 ноября – 22 ноября')
  assert.equal(shiftAnchor('month', '2026-01-31', -1), '2025-12-01'); assert.equal(shiftAnchor('month', '2026-12-15', 1), '2027-01-01')
  assert.equal(shiftAnchor('week', '2026-11-21', 1), '2026-11-28'); assert.equal(shiftAnchor('list', '2026-11-21', -1), '2026-11-07')
})

test('сервер: событие Google → для показа', () => {
  const base = { id: 'g1', summary: ' Встреча ', start: { dateTime: '2026-11-21T10:00:00+03:00' }, end: { dateTime: '2026-11-21T11:00:00+03:00' }, htmlLink: 'https://calendar.google.com/x', location: 'Офис' }
  assert.deepEqual(toViewEvent(base, 'cal'), { id: 'g1', calendar_id: 'cal', title: 'Встреча', all_day: false, start: '2026-11-21T10:00:00+03:00', end: '2026-11-21T11:00:00+03:00', location: 'Офис', url: 'https://calendar.google.com/x' })
  assert.equal(toViewEvent({ ...base, status: 'cancelled' }, 'cal'), null)
  assert.equal(toViewEvent({ ...base, attendees: [{ self: true, responseStatus: 'declined' }] }, 'cal'), null)
  const allDay = toViewEvent({ id: 'g2', start: { date: '2026-11-21' }, end: { date: '2026-11-22' } }, 'cal')!
  assert.equal(allDay.all_day, true); assert.equal(allDay.title, '(без названия)')
})

test('сервер: проверка периода', () => {
  assert.equal(checkRange('2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z'), null)
  assert.match(checkRange('x', 'y')!, /time_min/)
  assert.match(checkRange('2026-11-02T00:00:00Z', '2026-11-01T00:00:00Z')!, /раньше/)
  assert.match(checkRange('2026-01-01T00:00:00Z', '2026-06-01T00:00:00Z')!, /больше/)
})

test('блок kola-calendar: параметры', async () => {
  const { parseCalendarBlock } = await import('../src/calendarModel.ts')
  assert.deepEqual(parseCalendarBlock(''), { unknown: [] })
  assert.deepEqual(parseCalendarBlock('вид: неделя\nкалендари: Личный, Работа\nзадачи: нет\nчто-то'), { mode: 'week', calendars: ['Личный', 'Работа'], showTasks: false, unknown: ['что-то'] })
  assert.equal(parseCalendarBlock('view: agenda').mode, 'list')
})
