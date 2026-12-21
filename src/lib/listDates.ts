// Заголовки дней и месяцев для списков «Скоро» и «Журнал»
import { addDays } from './time'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const dateOf = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)))
const fmt = (day: string, o: Intl.DateTimeFormatOptions) => dateOf(day).toLocaleDateString('ru-RU', o)

/** «Завтра» / «Среда» и справа мелким — «23 декабря» (с годом, если он не текущий) */
export function dayParts(day: string, today: string): { title: string; sub: string } {
  const title = day === today ? 'Сегодня' : day === addDays(today, 1) ? 'Завтра' : day === addDays(today, -1) ? 'Вчера' : cap(fmt(day, { weekday: 'long' }))
  const sameYear = day.slice(0, 4) === today.slice(0, 4)
  return { title, sub: fmt(day, sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' }) }
}
/** «Январь 2027» по строке «2027-01» */
export const monthTitle = (ym: string) => cap(fmt(ym + '-01', { month: 'long', year: 'numeric' }))
