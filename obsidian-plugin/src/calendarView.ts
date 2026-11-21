// Вкладка «Календарь» (Google Календарь + задачи KolaApp) — открывается командой или из меню KolaApp
import { ItemView, type WorkspaceLeaf } from 'obsidian'
import type KolaPlugin from './main'
import { KolaCalendar } from './calendar'

export const CALENDAR_VIEW = 'kolaapp-calendar'

export class CalendarItemView extends ItemView {
  constructor(leaf: WorkspaceLeaf, private plugin: KolaPlugin) { super(leaf) }
  getViewType() { return CALENDAR_VIEW }
  getDisplayText() { return 'Календарь' }
  getIcon() { return 'calendar-days' }
  async onOpen() {
    this.contentEl.empty()
    this.contentEl.addClass('kola-cal-view')
    this.addChild(new KolaCalendar(this.contentEl.createDiv(), this.plugin, null))
  }
}
