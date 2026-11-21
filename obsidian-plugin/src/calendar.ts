// Календарь Google в Obsidian: месяц, неделя или список на 14 дней; события выбранных календарей цветом календаря,
// по желанию — задачи KolaApp на те же дни. Один и тот же компонент — во вкладке «Календарь» и в блоке ```kola-calendar```.
import { MarkdownRenderChild, Menu, setIcon } from 'obsidian'
import type KolaPlugin from './main'
import type { GoogleCalendar, KTask } from './api'
import { ymd } from './format'
import {
  eventsByDay, rangeOf, shiftAnchor, shortDay, timeLabel, titleOf, visibleDays, weekdayOf, WEEKDAYS,
  type CalEvent, type CalMode, type CalendarBlockOptions,
} from './calendarModel'

const MODE_LABELS: [CalMode, string][] = [['month', 'Месяц'], ['week', 'Неделя'], ['list', 'Список']]
/** Сколько событий видно в клетке месяца; остальные — «ещё N» */
const MONTH_CHIPS = 3

type Item = { kind: 'event'; e: CalEvent; color: string } | { kind: 'task'; t: KTask }

/** Порядок в дне: на целый день — первыми, затем по времени начала, задачи без времени — в конце */
function sortKey(it: Item, day: string): string {
  if (it.kind === 'task') return it.t.start_time ? '1' + it.t.start_time.slice(0, 5) : '2' + it.t.title
  if (it.e.all_day) return '0' + it.e.title
  const t = timeLabel(it.e, day, false)
  return '1' + (t === '…' ? '00:00' : t)
}

export class KolaCalendar extends MarkdownRenderChild {
  private mode: CalMode
  private anchor = ymd(new Date())
  private calendars: GoogleCalendar[] = []
  private events: CalEvent[] = []
  private tasks: KTask[] = []
  private problem = ''
  private warnings: string[] = []
  private loading = false
  private loadedKey = ''
  private stop?: () => void

  /** block — параметры блока ```kola-calendar``` (во вкладке — пусто: всё из настроек плагина) */
  constructor(el: HTMLElement, private plugin: KolaPlugin, private block: CalendarBlockOptions | null) {
    super(el)
    this.mode = block?.mode ?? plugin.settings.calendarMode
  }

  onload() {
    this.containerEl.addClass('kola-cal')
    this.stop = this.plugin.onChange(() => void this.fetchData(true))
    this.registerInterval(window.setInterval(() => void this.fetchData(true), 5 * 60_000))
    void this.fetchData(false)
  }
  onunload() { this.stop?.() }

  private get showTasks() { return this.block?.showTasks ?? this.plugin.settings.calendarShowTasks }

  /** Какие календари показывать: из блока (по названиям) или выбранные галочками; по умолчанию — основной */
  private selectedIds(): string[] {
    if (this.block?.calendars?.length) {
      const names = this.block.calendars.map(n => n.toLowerCase())
      return this.calendars.filter(c => names.some(n => c.summary.toLowerCase() === n || c.summary.toLowerCase().includes(n))).map(c => c.id)
    }
    const saved = this.plugin.settings.calendarIds?.filter(id => this.calendars.some(c => c.id === id))
    if (saved?.length) return saved
    const primary = this.calendars.find(c => c.primary) ?? this.calendars[0]
    return primary ? [primary.id] : []
  }

  private async fetchData(force: boolean) {
    const days = visibleDays(this.mode, this.anchor)
    const key = `${this.mode}|${days[0]}|${days[days.length - 1]}`
    if (this.loading || (!force && key === this.loadedKey)) { this.draw(); return }
    this.loading = true
    this.draw()
    try {
      const api = this.plugin.api
      this.problem = ''; this.warnings = []
      if (!api || !(await api.email())) { this.problem = 'Войдите в KolaApp в настройках плагина.'; return }
      const status = await api.googleStatus(force)
      if (!status.connected) { this.problem = 'Google Календарь не подключён. Подключите его в KolaApp: ⚙ Настройки → Google Календарь.'; return }
      this.calendars = status.calendars
      const ids = this.selectedIds()
      const { timeMin, timeMax } = rangeOf(days)
      const [ev, tasks] = await Promise.all([
        ids.length ? api.googleEvents(timeMin, timeMax, ids) : Promise.resolve({ events: [], errors: [] }),
        this.showTasks ? api.tasks({ range: { from: days[0], to: days[days.length - 1], overdue: false }, showDone: true, label: '', unknown: [] }).then(r => r.tasks) : Promise.resolve([]),
      ])
      this.events = ev.events; this.tasks = tasks
      this.warnings = ev.errors.map(x => `${this.calendars.find(c => c.id === x.calendar_id)?.summary ?? x.calendar_id}: ${x.error}`)
      if (!status.can_list_calendars) this.warnings.push('Список календарей недоступен — переподключите Google в KolaApp, чтобы выбирать календари.')
      if (this.block?.calendars?.length && !ids.length) this.warnings.push(`Не найдены календари: ${this.block.calendars.join(', ')}`)
      this.loadedKey = key
    } catch (e) {
      this.problem = 'Не получилось загрузить календарь: ' + (e as Error).message
    } finally {
      this.loading = false
      this.draw()
    }
  }

  private go(anchor: string, mode = this.mode) {
    this.anchor = anchor
    if (mode !== this.mode) {
      this.mode = mode
      if (!this.block?.mode) { this.plugin.settings.calendarMode = mode; void this.plugin.saveSettings() }
    }
    void this.fetchData(false)
  }

  private colorOf(id: string) { return this.calendars.find(c => c.id === id)?.color || 'var(--interactive-accent)' }

  // ---------- отрисовка ----------
  private draw() {
    const root = this.containerEl
    root.empty()
    const days = visibleDays(this.mode, this.anchor)
    this.header(root, days)
    if (this.problem) { root.createDiv({ cls: 'kola-cal-empty', text: this.problem }); return }
    for (const w of this.warnings) root.createDiv({ cls: 'kola-block-hint', text: w })
    if (this.loading && !this.loadedKey) { root.createDiv({ cls: 'kola-cal-empty', text: 'Загрузка…' }); return }
    const byDay = this.itemsByDay(days)
    if (this.mode === 'month') this.month(root, days, byDay)
    else if (this.mode === 'week') this.week(root, days, byDay)
    else this.list(root, days, byDay)
  }

  private header(root: HTMLElement, days: string[]) {
    const head = root.createDiv('kola-cal-head')
    const nav = head.createDiv('kola-cal-nav')
    const btn = (icon: string, label: string, fn: () => void) => { const b = nav.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': label } }); setIcon(b, icon); b.onclick = fn; return b }
    btn('chevron-left', 'Назад', () => this.go(shiftAnchor(this.mode, this.anchor, -1)))
    nav.createEl('button', { cls: 'kola-cal-today', text: 'Сегодня' }).onclick = () => this.go(ymd(new Date()))
    btn('chevron-right', 'Вперёд', () => this.go(shiftAnchor(this.mode, this.anchor, 1)))
    head.createDiv({ cls: 'kola-cal-title', text: titleOf(this.mode, this.anchor, days) + (this.loading ? ' · …' : '') })
    const tools = head.createDiv('kola-cal-tools')
    if (!this.block?.mode) {
      const seg = tools.createDiv('kola-cal-modes')
      for (const [m, label] of MODE_LABELS) {
        const b = seg.createEl('button', { text: label, cls: m === this.mode ? 'is-active' : '' })
        b.onclick = () => this.go(this.anchor, m)
      }
    }
    const pick = tools.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Какие календари показывать' } })
    setIcon(pick, 'calendar-check')
    pick.onclick = e => this.calendarMenu(e)
    const refresh = tools.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': 'Обновить' } })
    setIcon(refresh, 'refresh-cw')
    refresh.onclick = () => void this.fetchData(true)
  }

  /** Галочки календарей (запоминаются для всех календарей плагина) и «задачи KolaApp» */
  private calendarMenu(e: MouseEvent) {
    const menu = new Menu()
    if (this.block?.calendars?.length) menu.addItem(i => i.setTitle('Календари заданы в блоке (строка «календари:»)').setDisabled(true))
    else {
      const chosen = new Set(this.selectedIds())
      for (const c of this.calendars) {
        menu.addItem(i => i.setTitle(c.summary + (c.primary ? ' (основной)' : '')).setChecked(chosen.has(c.id)).onClick(async () => {
          chosen.has(c.id) ? chosen.delete(c.id) : chosen.add(c.id)
          this.plugin.settings.calendarIds = [...chosen]
          await this.plugin.saveSettings()
          this.plugin.notifyChanged()
        }))
      }
      if (!this.calendars.length) menu.addItem(i => i.setTitle('Календарей пока нет').setDisabled(true))
    }
    if (this.block?.showTasks === undefined) {
      menu.addSeparator()
      menu.addItem(i => i.setTitle('Задачи KolaApp').setChecked(this.plugin.settings.calendarShowTasks).onClick(async () => {
        this.plugin.settings.calendarShowTasks = !this.plugin.settings.calendarShowTasks
        await this.plugin.saveSettings()
        this.plugin.notifyChanged()
      }))
    }
    menu.showAtMouseEvent(e)
  }

  private itemsByDay(days: string[]): Map<string, Item[]> {
    const ev = eventsByDay(this.events, days)
    const out = new Map<string, Item[]>()
    for (const d of days) {
      const items: Item[] = [
        ...ev.get(d)!.map(e => ({ kind: 'event' as const, e, color: this.colorOf(e.calendar_id) })),
        ...this.tasks.filter(t => t.due_date === d).map(t => ({ kind: 'task' as const, t })),
      ]
      out.set(d, items.sort((a, b) => sortKey(a, d).localeCompare(sortKey(b, d))))
    }
    return out
  }

  private chip(parent: HTMLElement, item: Item, day: string, withTime: boolean) {
    const el = parent.createDiv('kola-cal-item')
    if (item.kind === 'event') {
      const e = item.e
      el.addClass(e.all_day ? 'is-allday' : 'is-timed')
      el.style.setProperty('--kola-cal-color', item.color)
      const t = timeLabel(e, day, withTime)
      if (t) el.createSpan({ cls: 'kola-cal-time', text: t })
      el.createSpan({ cls: 'kola-cal-text', text: e.title })
      el.setAttr('title', [e.title, timeLabel(e, day), e.location].filter(Boolean).join(' · '))
      if (e.url) { el.addClass('is-link'); el.onclick = () => window.open(e.url!) }
    } else {
      const t = item.t
      el.addClass('is-task')
      if (t.status === 'done') el.addClass('is-done')
      const icon = el.createSpan('kola-cal-task-icon'); setIcon(icon, t.status === 'done' ? 'check-circle-2' : 'circle')
      if (t.start_time) el.createSpan({ cls: 'kola-cal-time', text: t.start_time.slice(0, 5) })
      el.createSpan({ cls: 'kola-cal-text', text: t.title })
      el.setAttr('title', 'Задача KolaApp: ' + t.title)
      const url = this.plugin.taskUrl(t.id)
      if (url) { el.addClass('is-link'); el.onclick = () => window.open(url) }
    }
  }

  private month(root: HTMLElement, days: string[], byDay: Map<string, Item[]>) {
    const today = ymd(new Date()), month = this.anchor.slice(0, 7)
    const grid = root.createDiv('kola-cal-month')
    for (const w of WEEKDAYS) grid.createDiv({ cls: 'kola-cal-wd', text: w })
    for (const d of days) {
      const cell = grid.createDiv('kola-cal-cell')
      if (d.slice(0, 7) !== month) cell.addClass('is-other')
      if (d === today) cell.addClass('is-today')
      const num = cell.createEl('button', { cls: 'kola-cal-num', text: String(Number(d.slice(8))), attr: { 'aria-label': `${shortDay(d)}: показать списком` } })
      num.onclick = () => this.go(d, 'list')
      const items = byDay.get(d)!
      for (const it of items.slice(0, MONTH_CHIPS)) this.chip(cell, it, d, false)
      if (items.length > MONTH_CHIPS) {
        const more = cell.createEl('button', { cls: 'kola-cal-more', text: `+${items.length - MONTH_CHIPS}`, attr: { 'aria-label': `ещё ${items.length - MONTH_CHIPS}` } })
        more.onclick = () => this.go(d, 'list')
      }
    }
  }

  private week(root: HTMLElement, days: string[], byDay: Map<string, Item[]>) {
    const today = ymd(new Date())
    const wrap = root.createDiv('kola-cal-week')
    for (const d of days) {
      const col = wrap.createDiv('kola-cal-col' + (d === today ? ' is-today' : ''))
      col.createDiv({ cls: 'kola-cal-colhead', text: `${weekdayOf(d)}, ${Number(d.slice(8))}` })
      const items = byDay.get(d)!
      if (!items.length) col.createDiv({ cls: 'kola-cal-none', text: '—' })
      for (const it of items) this.chip(col, it, d, false)
    }
  }

  private list(root: HTMLElement, days: string[], byDay: Map<string, Item[]>) {
    const today = ymd(new Date())
    const wrap = root.createDiv('kola-cal-list')
    let any = false
    for (const d of days) {
      const items = byDay.get(d)!
      if (!items.length && d !== today) continue
      any = true
      const day = wrap.createDiv('kola-cal-day' + (d === today ? ' is-today' : ''))
      day.createDiv({ cls: 'kola-cal-dayhead', text: `${d === today ? 'Сегодня · ' : ''}${weekdayOf(d)}, ${shortDay(d)}` })
      if (!items.length) day.createDiv({ cls: 'kola-cal-none', text: 'Свободный день' })
      for (const it of items) this.chip(day, it, d, true)
    }
    if (!any) wrap.createDiv({ cls: 'kola-cal-empty', text: 'В эти дни ничего нет' })
  }
}

