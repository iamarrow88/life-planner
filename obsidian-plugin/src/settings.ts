// Настройки плагина: подключение к базе KolaApp, вход, адрес приложения для ссылок, дневник и сводка дня
import { App, Notice, PluginSettingTab, Setting } from 'obsidian'
import type KolaPlugin from './main'
import type { DiaryState } from './reconcile'
import { dailyConfig } from './daily'
import type { CalMode } from './calendarModel'

export interface KolaSettings {
  url: string
  key: string
  /** Адрес KolaApp (сайт) — для ссылок «открыть задачу» */
  appUrl: string
  diary: boolean
  summary: boolean
  diaryHeading: string
  summaryHeading: string
  /** Сессия входа Supabase (хранится в настройках плагина внутри хранилища) */
  auth: Record<string, string>
  /** На чём сошлись приложение и заметка при прошлой синхронизации — по дням */
  lastSynced: Record<string, DiaryState>
  fullSyncDone: boolean
  /** За какой день уже записан итоговый вариант сводки */
  summaryFinalFor: string
  /** Календарь: выбранные календари Google (null — основной), вид и показ задач KolaApp */
  calendarIds: string[] | null
  calendarMode: CalMode
  calendarShowTasks: boolean
  /** Желания ↔ заметки папки */
  wishes: boolean
  wishesFolder: string
  /** На чём сошлись приложение и заметка при прошлой синхронизации — по id желания */
  wishesLast: Record<string, { hash: string }>
}

export const DEFAULTS: KolaSettings = {
  url: '', key: '', appUrl: '', diary: true, summary: true, diaryHeading: 'Дневник', summaryHeading: 'День в KolaApp',
  auth: {}, lastSynced: {}, fullSyncDone: false, summaryFinalFor: '',
  calendarIds: null, calendarMode: 'month', calendarShowTasks: true,
  wishes: true, wishesFolder: 'Желания', wishesLast: {},
}

export class KolaSettingTab extends PluginSettingTab {
  private email = ''
  private password = ''

  constructor(app: App, private plugin: KolaPlugin) { super(app, plugin) }

  display() { void this.render() }

  private async render() {
    const { containerEl: el } = this, p = this.plugin
    el.empty()

    new Setting(el).setName('Подключение').setHeading()
    new Setting(el).setName('Адрес Supabase').setDesc(p.defaultUrl() ? `По умолчанию — из .env приложения: ${p.defaultUrl()}` : 'VITE_SUPABASE_URL из .env приложения')
      .addText(t => t.setPlaceholder(p.defaultUrl() || 'https://….supabase.co').setValue(p.settings.url).onChange(async v => { p.settings.url = v.trim(); await p.saveSettings(); p.connect() }))
    new Setting(el).setName('Публичный ключ').setDesc(p.defaultKey() ? 'По умолчанию — из .env приложения' : 'VITE_SUPABASE_ANON_KEY из .env приложения')
      .addText(t => t.setPlaceholder(p.defaultKey() ? 'из .env' : 'eyJ… или sb_publishable_…').setValue(p.settings.key).onChange(async v => { p.settings.key = v.trim(); await p.saveSettings(); p.connect() }))

    const who = p.api ? await p.api.email().catch(() => null) : null
    if (!p.api) el.createEl('p', { cls: 'setting-item-description', text: 'Укажите адрес Supabase и ключ, чтобы войти.' })
    else if (who) {
      new Setting(el).setName('Вход').setDesc(`Вы вошли как ${who}. Сессия хранится в настройках плагина внутри этого хранилища — если хранилище синхронизируется, она поедет вместе с ним.`)
        .addButton(b => b.setButtonText('Выйти').onClick(async () => { await p.api!.signOut(); p.notifyChanged(); this.display() }))
    } else {
      new Setting(el).setName('Почта').addText(t => t.setValue(this.email).onChange(v => { this.email = v.trim() }))
      new Setting(el).setName('Пароль').setDesc('Пароль не сохраняется — только сессия входа, как в приложении.')
        .addText(t => { t.inputEl.type = 'password'; t.onChange(v => { this.password = v }) })
        .addButton(b => b.setButtonText('Войти').setCta().onClick(async () => {
          try { await p.api!.signIn(this.email, this.password); this.password = ''; new Notice('KolaApp: вход выполнен'); p.notifyChanged(); void p.syncNow(false); this.display() }
          catch (e) { new Notice('KolaApp: ' + (e as Error).message) }
        }))
    }
    new Setting(el).setName('Адрес KolaApp').setDesc('Сайт приложения, например https://имя.github.io/life-planner/ — тогда названия задач в заметках станут ссылками на них.')
      .addText(t => t.setPlaceholder('https://…').setValue(p.settings.appUrl).onChange(async v => { p.settings.appUrl = v.trim(); await p.saveSettings() }))

    const cfg = dailyConfig(this.app)
    new Setting(el).setName('Ежедневные заметки').setHeading()
    el.createEl('p', { cls: 'setting-item-description', text: `Папка: ${cfg.folder || 'корень хранилища'} · формат имени: ${cfg.format}${cfg.template ? ` · шаблон: ${cfg.template}` : ''}. Меняется в настройках встроенного плагина «Ежедневные заметки».` })
    new Setting(el).setName('Дневник').setDesc('Запись дня из KolaApp — в раздел заметки, настроение и ♥ — в свойства mood и favorite. Правки в заметке уходят обратно в приложение.')
      .addToggle(t => t.setValue(p.settings.diary).onChange(async v => { p.settings.diary = v; await p.saveSettings() }))
    new Setting(el).setName('Заголовок раздела дневника').addText(t => t.setValue(p.settings.diaryHeading).onChange(async v => { p.settings.diaryHeading = v.trim() || DEFAULTS.diaryHeading; await p.saveSettings() }))
    new Setting(el).setName('Сводка дня').setDesc('Что сделано, время по сферам и привычки — в отдельном разделе заметки дня. Обновляется сама, раздел перезаписывается.')
      .addToggle(t => t.setValue(p.settings.summary).onChange(async v => { p.settings.summary = v; await p.saveSettings() }))
    new Setting(el).setName('Заголовок раздела сводки').addText(t => t.setValue(p.settings.summaryHeading).onChange(async v => { p.settings.summaryHeading = v.trim() || DEFAULTS.summaryHeading; await p.saveSettings() }))
    new Setting(el).setName('Желания').setHeading()
    new Setting(el).setName('Желания в заметках').setDesc('Каждое желание из KolaApp — заметка в папке ниже (название — имя файла, свойства price, link, category, fulfilled). Новая заметка в этой папке становится желанием в приложении.')
      .addToggle(t => t.setValue(p.settings.wishes).onChange(async v => { p.settings.wishes = v; await p.saveSettings() }))
    new Setting(el).setName('Папка желаний').addText(t => t.setPlaceholder('Желания').setValue(p.settings.wishesFolder).onChange(async v => { p.settings.wishesFolder = v.trim() || DEFAULTS.wishesFolder; await p.saveSettings() }))
    new Setting(el).setName('Календарь').setHeading()
    el.createEl('p', { cls: 'setting-item-description', text: 'События Google Календаря — из того же подключения, что в KolaApp (⚙ Настройки → Google Календарь). Какие календари показывать, выбирается значком над календарём. Вкладка открывается командой «Открыть календарь» или из меню KolaApp; в заметку календарь вставляется блоком kola-calendar.' })
    new Setting(el).setName('Задачи KolaApp в календаре').setDesc('Показывать задачи с датой рядом с событиями')
      .addToggle(t => t.setValue(p.settings.calendarShowTasks).onChange(async v => { p.settings.calendarShowTasks = v; await p.saveSettings(); p.notifyChanged() }))
    new Setting(el).setName('Синхронизация').setHeading()
    new Setting(el).setName('Синхронизировать сейчас').setDesc('Обычно это происходит само: при открытии Obsidian, раз в 5 минут и после правки заметки дня.')
      .addButton(b => b.setButtonText('Синхронизировать').onClick(() => void p.syncNow(true)))
  }
}
