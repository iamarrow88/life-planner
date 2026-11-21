// Идущий таймер KolaApp в строке состояния Obsidian и выбор задачи для запуска таймера.
// Состояние спрашиваем у базы раз в 30 секунд и после действий плагина; секунды тикают на месте.
import { FuzzySuggestModal, Menu, Notice, setIcon } from 'obsidian'
import type KolaPlugin from './main'
import type { KTask, Running } from './api'
import { fmtClock, ymd } from './format'

export class TimerStatus {
  private el: HTMLElement
  private run: Running | null = null

  constructor(private plugin: KolaPlugin) {
    this.el = plugin.addStatusBarItem()
    this.el.addClass('kola-status', 'mod-clickable')
    this.el.onclick = e => this.plugin.openMenu(e)
    plugin.registerInterval(window.setInterval(() => this.paint(), 1000))
    plugin.registerInterval(window.setInterval(() => void this.refresh(), 30_000))
    plugin.onChange(() => void this.refresh())
  }

  get current() { return this.run }

  async refresh() {
    const api = this.plugin.api
    try { this.run = api && (await api.email()) ? await api.running() : null } catch { /* нет сети — оставляем как было */ }
    this.paint()
  }

  private paint() {
    this.el.empty()
    if (!this.run) { this.el.hide(); return }
    this.el.show()
    const icon = this.el.createSpan('kola-status-dot')
    setIcon(icon, 'timer')
    const sec = (Date.now() - Date.parse(this.run.started_at)) / 1000
    this.el.createSpan({ text: ` ${this.run.title} · ${fmtClock(sec)}` })
    this.el.setAttr('aria-label', 'Таймер KolaApp: нажмите, чтобы остановить')
  }
}

/** Выбор задачи для таймера: сегодняшние и просроченные, затем «Входящие» */
export class TaskSuggest extends FuzzySuggestModal<KTask> {
  constructor(private plugin: KolaPlugin, private tasks: KTask[]) {
    super(plugin.app)
    this.setPlaceholder('Задача для таймера…')
  }
  getItems() { return this.tasks }
  getItemText(t: KTask) { return t.title }
  async onChooseItem(t: KTask) {
    try { await this.plugin.api!.startTimer(t.id); new Notice(`Таймер: ${t.title}`); this.plugin.notifyChanged() }
    catch (e) { new Notice('KolaApp: ' + (e as Error).message) }
  }
}

export async function pickTaskForTimer(plugin: KolaPlugin) {
  const api = plugin.api
  if (!api || !(await api.email())) { new Notice('KolaApp: войдите в настройках плагина'); return }
  const today = ymd(new Date())
  const [day, inbox] = await Promise.all([
    api.tasks({ range: { from: today, to: today, overdue: true }, showDone: false, label: '', unknown: [] }),
    api.tasks({ inbox: true, showDone: false, label: '', unknown: [] }),
  ])
  const seen = new Set<string>()
  const list = [...day.tasks, ...inbox.tasks].filter(t => !seen.has(t.id) && seen.add(t.id))
  if (!list.length) { new Notice('KolaApp: на сегодня и во «Входящих» задач нет'); return }
  new TaskSuggest(plugin, list).open()
}

/** Меню плагина: из строки состояния и со значка на боковой панели (на телефоне строки состояния нет) */
export function buildMenu(plugin: KolaPlugin, menu: Menu) {
  const run = plugin.timer?.current
  if (run) {
    menu.addItem(i => i.setTitle(`Остановить: ${run.title}`).setIcon('square').onClick(async () => {
      try { await plugin.api!.stopTimer(); new Notice('Таймер остановлен'); plugin.notifyChanged() } catch (e) { new Notice('KolaApp: ' + (e as Error).message) }
    }))
  } else menu.addItem(i => i.setTitle('Запустить таймер…').setIcon('play').onClick(() => void pickTaskForTimer(plugin)))
  menu.addItem(i => i.setTitle('Календарь').setIcon('calendar-days').onClick(() => void plugin.openCalendar()))
  menu.addItem(i => i.setTitle('Синхронизировать дневник и сводку').setIcon('refresh-cw').onClick(() => void plugin.syncNow(true)))
  const app = plugin.appUrl()
  if (app) menu.addItem(i => i.setTitle('Открыть KolaApp').setIcon('external-link').onClick(() => window.open(app)))
}
