// Плагин Obsidian для KolaApp:
//   * дневник KolaApp ↔ ежедневные заметки (sync.ts), сводка дня в заметке;
//   * «Задача из строки» — строка заметки уходит во «Входящие» со ссылкой на заметку;
//   * блок ```kola``` — живой список задач (block.ts);
//   * таймер в строке состояния и меню плагина (timer.ts).
import { Editor, MarkdownView, Menu, Notice, Plugin, TFile, type MarkdownFileInfo } from 'obsidian'
import { KolaApi } from './api'
import { KolaBlock } from './block'
import { dailyConfig, dayOfPath } from './daily'
import { lineToTitle } from './format'
import { DEFAULTS, KolaSettingTab, type KolaSettings } from './settings'
import { Sync } from './sync'
import { WishSync } from './wishes'
import { TimerStatus, buildMenu, pickTaskForTimer } from './timer'
import { KolaCalendar } from './calendar'
import { parseCalendarBlock } from './calendarModel'
import { CALENDAR_VIEW, CalendarItemView } from './calendarView'
import { parseTags } from '../../src/lib/tags'

export default class KolaPlugin extends Plugin {
  settings: KolaSettings = { ...DEFAULTS }
  api: KolaApi | null = null
  sync = new Sync(this)
  wishes = new WishSync(this)
  timer: TimerStatus | null = null
  private listeners = new Set<() => void>()
  private pending = new Map<string, number>()

  defaultUrl() { return __KOLA_URL__ }
  defaultKey() { return __KOLA_KEY__ }

  /** Подписка на «данные изменились» (отметили задачу, запустили таймер, вошли): блоки и таймер перерисовываются */
  onChange(cb: () => void) { this.listeners.add(cb); return () => { this.listeners.delete(cb) } }
  notifyChanged() { for (const cb of this.listeners) cb() }

  appUrl() { const u = this.settings.appUrl.trim(); return u ? (u.endsWith('/') ? u : u + '/') : '' }
  /** Ссылка, по которой KolaApp откроет карточку задачи */
  taskUrl(id: string) { const u = this.appUrl(); return u ? `${u}today?task=${encodeURIComponent(id)}` : null }

  async onload() {
    await this.loadSettings()
    this.connect()
    this.addSettingTab(new KolaSettingTab(this.app, this))
    this.registerMarkdownCodeBlockProcessor('kola', (source, el, ctx) => ctx.addChild(new KolaBlock(el, source, this)))
    this.registerMarkdownCodeBlockProcessor('kola-calendar', (source, el, ctx) => ctx.addChild(new KolaCalendar(el, this, parseCalendarBlock(source))))
    this.registerView(CALENDAR_VIEW, leaf => new CalendarItemView(leaf, this))
    this.timer = new TimerStatus(this)
    this.addRibbonIcon('list-checks', 'KolaApp', e => this.openMenu(e))

    this.addCommand({ id: 'open-calendar', name: 'Открыть календарь', callback: () => void this.openCalendar() })
    this.addCommand({ id: 'sync', name: 'Синхронизировать дневник и сводку дня', callback: () => void this.syncNow(true) })
    this.addCommand({ id: 'sync-wishes', name: 'Синхронизировать желания', callback: () => void this.wishes.sync(true).catch(e => new Notice('KolaApp: ' + (e as Error).message)) })
    this.addCommand({ id: 'task-from-line', name: 'Задача из строки → во «Входящие»', editorCallback: (editor, ctx) => void this.taskFromLine(editor, ctx) })
    this.addCommand({ id: 'timer-start', name: 'Запустить таймер…', callback: () => void pickTaskForTimer(this) })
    this.addCommand({
      id: 'timer-stop', name: 'Остановить таймер', callback: async () => {
        try { await this.api?.stopTimer(); new Notice('Таймер остановлен'); this.notifyChanged() } catch (e) { new Notice('KolaApp: ' + (e as Error).message) }
      },
    })
    // правка в контекстном меню редактора — то же, что команда
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor, view) => {
      menu.addItem(i => i.setTitle('Задача в KolaApp').setIcon('list-plus').onClick(() => void this.taskFromLine(editor, view)))
    }))

    // правка ежедневной заметки → через 3 секунды тишины переносим запись дневника в приложение
    this.registerEvent(this.app.vault.on('modify', file => {
      if (!(file instanceof TFile) || !this.settings.diary) return
      const day = dayOfPath(dailyConfig(this.app), file.path)
      if (!day || this.sync.isOwnWrite(file.path)) return
      window.clearTimeout(this.pending.get(day))
      this.pending.set(day, window.setTimeout(() => { this.pending.delete(day); void this.sync.syncOneDay(day).then(r => this.report(r, false)).catch(() => { /* нет сети — догоним при следующей синхронизации */ }) }, 3000))
    }))
    this.registerInterval(window.setInterval(() => void this.syncNow(false), 5 * 60_000))
    this.app.workspace.onLayoutReady(() => {
      void this.timer?.refresh(); void this.syncNow(false)
      // события файлов подключаем после загрузки хранилища: на старте Obsidian шлёт «create» для каждого файла
      const onWishFile = (f: unknown) => { if (f instanceof TFile && this.settings.wishes && this.wishes.inFolder(f.path) && !this.sync.isOwnWrite(f.path)) this.wishes.schedule() }
      this.registerEvent(this.app.vault.on('modify', onWishFile))
      this.registerEvent(this.app.vault.on('create', onWishFile))
      this.registerEvent(this.app.vault.on('rename', onWishFile))
    })
  }

  onunload() { for (const t of this.pending.values()) window.clearTimeout(t) }

  /** Клиент базы по настройкам (или по .env приложения, с которым собран плагин) */
  connect() {
    const url = this.settings.url || __KOLA_URL__, key = this.settings.key || __KOLA_KEY__
    const s = this.settings
    this.api = url && key ? new KolaApi(url, key, {
      getItem: k => s.auth[k] ?? null,
      setItem: (k, v) => { s.auth[k] = v; void this.saveSettings() },
      removeItem: k => { delete s.auth[k]; void this.saveSettings() },
    }) : null
    this.notifyChanged()
  }

  /** Вкладка «Календарь»: уже открытая — показать, иначе открыть новую */
  async openCalendar() {
    const ws = this.app.workspace
    const leaf = ws.getLeavesOfType(CALENDAR_VIEW)[0] ?? ws.getLeaf('tab')
    await leaf.setViewState({ type: CALENDAR_VIEW, active: true })
    await ws.revealLeaf(leaf)
  }

  openMenu(e: MouseEvent) { const menu = new Menu(); buildMenu(this, menu); menu.showAtMouseEvent(e) }

  async syncNow(manual: boolean) {
    if (!this.api) { if (manual) new Notice('KolaApp: укажите подключение в настройках плагина'); return }
    try {
      if (!(await this.api.email())) { if (manual) new Notice('KolaApp: войдите в настройках плагина'); return }
      const wishesDone = this.settings.wishes
        ? this.wishes.sync(manual).catch(e => { if (manual) new Notice('KolaApp: ' + (e as Error).message) })
        : Promise.resolve()
      const r = await this.sync.syncAll()
      if (this.settings.diary && !this.api.journalReady && manual) new Notice('KolaApp: в базе нет дневника — выполните planner_journal.sql в Supabase')
      this.report(r, manual)
      await wishesDone
    } catch (e) { if (manual) new Notice('KolaApp: ' + (e as Error).message) }
  }

  private report(r: { toNotes: number; toApp: number; conflicts: string[] }, manual: boolean) {
    if (r.conflicts.length) new Notice(`KolaApp: запись дневника правили и в приложении, и в заметке (${r.conflicts.join(', ')}). Сохранены обе версии — проверьте раздел «${this.settings.diaryHeading}».`, 10_000)
    else if (manual) new Notice(r.toNotes || r.toApp ? `KolaApp: в заметки — ${r.toNotes}, в приложение — ${r.toApp}` : 'KolaApp: всё уже совпадает')
  }

  /** Строка (или выделенный текст) заметки → задача во «Входящих»; в строку дописывается ссылка на задачу */
  async taskFromLine(editor: Editor, ctx: MarkdownView | MarkdownFileInfo) {
    const file = ctx.file
    if (!file) return
    if (!this.api || !(await this.api.email())) { new Notice('KolaApp: войдите в настройках плагина'); return }
    const sel = editor.getSelection()
    const lineNo = editor.getCursor().line
    const raw = sel || editor.getLine(lineNo)
    const { title, tags } = parseTags(lineToTitle(raw))
    if (!title) { new Notice('KolaApp: в строке нет текста для задачи'); return }
    if (!sel && /\]\([^)]*[?&]task=|\(→ KolaApp\)/.test(raw)) { new Notice('KolaApp: эта строка уже отправлена'); return }
    try {
      const link = `obsidian://open?vault=${encodeURIComponent(this.app.vault.getName())}&file=${encodeURIComponent(file.path)}`
      const id = await this.api.addInboxTask(title, tags, link, file.basename)
      const url = this.taskUrl(id)
      const mark = url ? ` [↗ KolaApp](${url})` : ' (→ KolaApp)'
      if (sel) editor.replaceSelection(sel + mark)
      else editor.setLine(lineNo, editor.getLine(lineNo).replace(/\s+$/, '') + mark)
      new Notice(`Во «Входящих»: ${title}`)
      this.notifyChanged()
    } catch (e) { new Notice('KolaApp: ' + (e as Error).message) }
  }

  async loadSettings() { this.settings = { ...DEFAULTS, ...((await this.loadData()) as Partial<KolaSettings> | null) } }
  async saveSettings() { await this.saveData(this.settings) }
}
