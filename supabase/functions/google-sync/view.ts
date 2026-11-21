// События Google для просмотра (календарь в плагине Obsidian): только чтение, ничего не синхронизирует.
import type { GEvent } from './sync.ts'

/** Событие в том виде, в котором его показывает календарь */
export interface ViewEvent {
  id: string
  calendar_id: string
  title: string
  /** Целый день: start / end — даты ГГГГ-ММ-ДД, end не включается (как в Google). Иначе — время ISO */
  all_day: boolean
  start: string
  end: string
  location: string | null
  url: string | null
}

/** Самый длинный период за один запрос: месяц с запасом по краям сетки */
export const MAX_RANGE_DAYS = 62
/** Сколько календарей можно запросить за раз */
export const MAX_CALENDARS = 20

type Ev = GEvent & { htmlLink?: string; location?: string }

/** Событие Google → для показа; null — не показываем (отменено, без времени или вы от него отказались) */
export function toViewEvent(e: Ev, calendarId: string): ViewEvent | null {
  if (e.status === 'cancelled') return null
  if (e.attendees?.some(a => a.self && a.responseStatus === 'declined')) return null
  const allDay = !!e.start?.date
  const start = e.start?.dateTime ?? e.start?.date, end = e.end?.dateTime ?? e.end?.date ?? start
  if (!start || !end) return null
  return { id: e.id, calendar_id: calendarId, title: e.summary?.trim() || '(без названия)', all_day: allDay, start, end, location: e.location?.trim() || null, url: e.htmlLink ?? null }
}

/** Проверка запроса: период и список календарей. Возвращает текст ошибки или null */
export function checkRange(timeMin: string, timeMax: string): string | null {
  const a = Date.parse(timeMin), b = Date.parse(timeMax)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 'Нужны time_min и time_max (дата и время ISO)'
  if (b <= a) return 'Конец периода раньше начала'
  if (b - a > MAX_RANGE_DAYS * 86_400_000) return `Период больше ${MAX_RANGE_DAYS} дней`
  return null
}
