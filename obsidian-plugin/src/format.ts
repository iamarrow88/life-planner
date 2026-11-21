// Форматирование и разбор, общие для плагина: время, даты, параметры блока ```kola```, текст сводки дня

/** 90 → «1 ч 30 мин», 45 → «45 мин» (как в приложении) */
export function fmtMinutes(min: number): string {
  const m = Math.max(0, Math.round(min))
  if (m < 60) return `${m} мин`
  const h = Math.floor(m / 60), r = m % 60
  return r ? `${h} ч ${r} мин` : `${h} ч`
}
/** Секунды таймера: 65 → «01:05», 3725 → «1:02:05» */
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(x)}` : `${two(m)}:${two(x)}`
}

/** Дата по местному времени: 'ГГГГ-ММ-ДД' */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return ymd(new Date(y, m - 1, d + n))
}
/** Начало и конец дня по местному времени — для запросов по меткам времени (done_at, started_at) */
export function dayBounds(day: string): { from: string; to: string } {
  const [y, m, d] = day.split('-').map(Number)
  return { from: new Date(y, m - 1, d).toISOString(), to: new Date(y, m - 1, d + 1).toISOString() }
}
/** Понедельник недели */
export function weekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  const wd = (new Date(y, m - 1, d).getDay() + 6) % 7
  return addDays(day, -wd)
}

// ---------- Параметры блока ```kola``` ----------
//   проект: Курс по Vue        сфера: Здоровье и Тело        тег: покупки
//   день: сегодня | завтра | вчера | неделя | 2026-11-21     входящие
//   выполненные: да | нет (по умолчанию нет)
// Пустой блок — задачи на сегодня (и просроченные). Английские названия тоже понимаются.

export interface KolaQuery {
  project?: string
  sphere?: string
  tag?: string
  /** Диапазон дат задач; overdue — добавить просроченные (у «сегодня») */
  range?: { from: string; to: string; overdue: boolean }
  inbox?: boolean
  showDone: boolean
  /** Подпись над списком */
  label: string
  /** Непонятые строки — покажем подсказку */
  unknown: string[]
}

const KEYS: Record<string, 'project' | 'sphere' | 'tag' | 'day' | 'done'> = {
  'проект': 'project', project: 'project', 'сфера': 'sphere', sphere: 'sphere', 'тег': 'tag', tag: 'tag',
  'день': 'day', day: 'day', 'дата': 'day', date: 'day', 'выполненные': 'done', done: 'done',
}
const YES = new Set(['да', 'yes', 'true', '1', 'показать', 'show'])

export function parseQuery(source: string, today: string): KolaQuery {
  const q: KolaQuery = { showDone: false, label: '', unknown: [] }
  const labels: string[] = []
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('//')) continue
    if (/^(входящие|inbox)$/i.test(line)) { q.inbox = true; labels.push('Входящие'); continue }
    const m = line.match(/^([^:]+):\s*(.*)$/)
    const key = m && KEYS[m[1].trim().toLowerCase()]
    if (!m || !key) { q.unknown.push(line); continue }
    const value = m[2].trim()
    if (key === 'project') { q.project = value; labels.push(`Проект «${value}»`) }
    else if (key === 'sphere') { q.sphere = value; labels.push(`Сфера «${value}»`) }
    else if (key === 'tag') { q.tag = value.replace(/^#/, '').toLowerCase(); labels.push('#' + q.tag) }
    else if (key === 'done') q.showDone = YES.has(value.toLowerCase())
    else {
      const r = dayRange(value, today)
      if (r) { q.range = r.range; labels.push(r.label) } else q.unknown.push(line)
    }
  }
  // ни проекта, ни сферы, ни тега, ни дня — показываем сегодня
  if (!q.project && !q.sphere && !q.tag && !q.range && !q.inbox) { const r = dayRange('сегодня', today)!; q.range = r.range; labels.push(r.label) }
  q.label = labels.join(' · ')
  return q
}

function dayRange(value: string, today: string): { range: { from: string; to: string; overdue: boolean }; label: string } | null {
  const v = value.trim().toLowerCase()
  if (v === 'сегодня' || v === 'today') return { range: { from: today, to: today, overdue: true }, label: 'Сегодня' }
  if (v === 'завтра' || v === 'tomorrow') { const d = addDays(today, 1); return { range: { from: d, to: d, overdue: false }, label: 'Завтра' } }
  if (v === 'вчера' || v === 'yesterday') { const d = addDays(today, -1); return { range: { from: d, to: d, overdue: false }, label: 'Вчера' } }
  if (v === 'неделя' || v === 'week') { const w = weekStart(today); return { range: { from: w, to: addDays(w, 6), overdue: false }, label: 'Эта неделя' } }
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return { range: { from: v, to: v, overdue: false }, label: v }
  return null
}

// ---------- Сводка дня ----------

export interface DaySummary {
  done: { title: string; sphere?: string | null; minutes?: number }[]
  time: { name: string; minutes: number }[]
  habits: { name: string; text: string; done: boolean }[]
}

/** Текст раздела «День в KolaApp» (markdown). Пустой день — короткая строка, чтобы раздел не пропадал */
export function summaryMarkdown(s: DaySummary): string {
  const out: string[] = []
  const total = s.time.reduce((sum, x) => sum + x.minutes, 0)
  if (s.done.length) {
    out.push(`**Сделано (${s.done.length})**`)
    for (const t of s.done) out.push(`- ${t.title}${t.sphere ? ` · ${t.sphere}` : ''}${t.minutes ? ` · ${fmtMinutes(t.minutes)}` : ''}`)
  }
  if (total >= 1) {
    if (out.length) out.push('')
    out.push(`**Время: ${fmtMinutes(total)}**`)
    for (const x of [...s.time].sort((a, b) => b.minutes - a.minutes)) if (x.minutes >= 1) out.push(`- ${x.name} — ${fmtMinutes(x.minutes)}`)
  }
  if (s.habits.length) {
    if (out.length) out.push('')
    const done = s.habits.filter(h => h.done).length
    out.push(`**Привычки: ${done} из ${s.habits.length}**`)
    for (const h of s.habits) out.push(`- ${h.done ? '✓' : '○'} ${h.name}${h.text ? ` — ${h.text}` : ''}`)
  }
  return out.length ? out.join('\n') : '_В KolaApp за этот день пока ничего не отмечено._'
}

// ---------- Задача из строки заметки ----------

/** Строка заметки → название задачи: без маркера списка, чекбокса и уже добавленной ссылки на KolaApp */
export function lineToTitle(line: string): string {
  return line
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/^\[.\]\s+/, '')
    .replace(/\s*\[[^\]]*KolaApp[^\]]*\]\([^)]*\)\s*$/i, '')
    .trim()
}
// теги из названия разбирает та же функция, что и в приложении: ../../src/lib/tags.ts (parseTags)
