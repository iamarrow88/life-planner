// Блок ```kola``` в заметке: живой список задач KolaApp с галочками, временем «потрачено / план» и таймером.
// Обновляется при открытии, по кнопке ↻, раз в минуту и после любых действий плагина (отметка, таймер, новая задача).
import { MarkdownRenderChild, Notice, setIcon } from 'obsidian'
import type KolaPlugin from './main'
import type { KTask } from './api'
import { fmtClock, fmtMinutes, parseQuery, ymd, type KolaQuery } from './format'

export class KolaBlock extends MarkdownRenderChild {
  private query: KolaQuery
  private stop?: () => void
  private loading = false

  constructor(el: HTMLElement, private source: string, private plugin: KolaPlugin) {
    super(el)
    this.query = parseQuery(source, ymd(new Date()))
  }

  onload() {
    this.containerEl.addClass('kola-block')
    this.stop = this.plugin.onChange(() => void this.render())
    this.registerInterval(window.setInterval(() => void this.render(), 60_000))
    void this.render()
  }
  onunload() { this.stop?.() }

  private async render() {
    if (this.loading) return
    this.loading = true
    try {
      // «сегодня» в блоке — на момент показа: после полуночи список сам переедет на новый день
      this.query = parseQuery(this.source, ymd(new Date()))
      const api = this.plugin.api
      if (!api || !(await api.email())) return this.message('Войдите в KolaApp в настройках плагина.')
      const [{ tasks, message }, running] = await Promise.all([api.tasks(this.query), api.running().catch(() => null)])
      const spent = tasks.length ? await api.spentSeconds(tasks.map(t => t.id)) : new Map<string, number>()
      const refs = await api.references()
      this.draw(tasks, message, spent, running?.task_id ?? null, refs.spheres.reduce((m, s) => m.set(s.id, s), new Map<string, { name: string; color: string }>()))
    } catch (e) {
      this.message('Не получилось загрузить задачи: ' + (e as Error).message)
    } finally { this.loading = false }
  }

  private head(root: HTMLElement) {
    const head = root.createDiv('kola-block-head')
    head.createSpan({ cls: 'kola-block-title', text: this.query.label || 'KolaApp' })
    const btn = head.createEl('button', { cls: 'clickable-icon kola-block-refresh', attr: { 'aria-label': 'Обновить' } })
    setIcon(btn, 'refresh-cw')
    btn.onclick = () => { void this.plugin.api?.references(true).then(() => this.render()) }
  }

  private message(text: string) {
    const root = this.containerEl; root.empty()
    this.head(root)
    root.createDiv({ cls: 'kola-block-empty', text })
    this.loading = false
  }

  private draw(tasks: KTask[], message: string | undefined, spent: Map<string, number>, runningTask: string | null, spheres: Map<string, { name: string; color: string }>) {
    const root = this.containerEl; root.empty()
    this.head(root)
    if (this.query.unknown.length) root.createDiv({ cls: 'kola-block-hint', text: `Непонятные строки: ${this.query.unknown.join('; ')}. Можно: проект, сфера, тег, день, входящие, выполненные.` })
    if (message || !tasks.length) { root.createDiv({ cls: 'kola-block-empty', text: message ?? 'Задач нет' }); return }
    const today = ymd(new Date())
    const list = root.createEl('ul', { cls: 'kola-tasks' })
    for (const t of tasks) {
      const done = t.status === 'done'
      const li = list.createEl('li', { cls: 'kola-task' + (done ? ' is-done' : '') })
      const box = li.createEl('input', { type: 'checkbox', cls: 'task-list-item-checkbox', attr: { 'aria-label': done ? 'Вернуть в работу' : 'Выполнено' } })
      box.checked = done
      box.onchange = async () => {
        box.disabled = true
        try { await this.plugin.api!.setDone(t, box.checked); this.plugin.notifyChanged() } catch (e) { new Notice('KolaApp: ' + (e as Error).message); box.checked = done } finally { box.disabled = false }
      }
      const body = li.createDiv('kola-task-body')
      const url = this.plugin.taskUrl(t.id)
      if (url) body.createEl('a', { cls: 'kola-task-title external-link', text: t.title, href: url })
      else body.createSpan({ cls: 'kola-task-title', text: t.title })
      const meta = body.createDiv('kola-task-meta')
      if (t.due_date && (t.due_date !== today || !this.query.range || this.query.range.from !== today)) {
        meta.createSpan({ cls: t.due_date < today && !done ? 'kola-overdue' : '', text: t.due_date === today ? 'сегодня' : t.due_date.slice(8) + '.' + t.due_date.slice(5, 7) })
      }
      if (t.start_time) meta.createSpan({ text: t.start_time.slice(0, 5) })
      const s = t.sphere_id ? spheres.get(t.sphere_id) : null
      if (s) { const sp = meta.createSpan('kola-sphere'); sp.createSpan({ cls: 'kola-dot', attr: { style: `background:${s.color}` } }); sp.appendText(s.name) }
      const sec = spent.get(t.id) ?? 0
      const isRunning = runningTask === t.id
      if (sec > 0 || t.estimate_minutes) {
        const time = meta.createSpan('kola-time')
        if (sec > 0) time.createSpan({ cls: 'kola-fact', text: isRunning ? fmtClock(sec) : fmtMinutes(sec / 60) })
        if (t.estimate_minutes) time.appendText((sec > 0 ? ' / ' : '') + fmtMinutes(t.estimate_minutes))
      }
      if (!done) {
        const btn = li.createEl('button', { cls: 'clickable-icon kola-timer-btn' + (isRunning ? ' is-running' : ''), attr: { 'aria-label': isRunning ? 'Остановить таймер' : 'Запустить таймер' } })
        setIcon(btn, isRunning ? 'square' : 'play')
        btn.onclick = async () => {
          btn.disabled = true
          try { isRunning ? await this.plugin.api!.stopTimer() : await this.plugin.api!.startTimer(t.id); this.plugin.notifyChanged() }
          catch (e) { new Notice('KolaApp: ' + (e as Error).message) } finally { btn.disabled = false }
        }
      }
    }
  }
}
