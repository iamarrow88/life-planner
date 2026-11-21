// Синхронизация дневника KolaApp с ежедневными заметками и запись сводки дня.
//   * дневник: в обе стороны, трёхсторонне (см. reconcile.ts); текст — в разделе «Дневник», настроение и ♥ — в свойствах mood / favorite;
//   * сводка дня: только из KolaApp в заметку (раздел «День в KolaApp» перезаписывается).
import { MarkdownView, TFile } from 'obsidian'
import type KolaPlugin from './main'
import type { JournalRow } from './api'
import { addDays, summaryMarkdown, ymd } from './format'
import { reconcile, normText, type DiaryState } from './reconcile'
import { dailyConfig, dailyFile, dayOfPath, ensureDailyFile, readMoodFavorite, readSection, writeSection } from './daily'

/** Сколько дней назад просматривать заметки при обычной синхронизации */
const WINDOW_DAYS = 60

export interface SyncReport { toNotes: number; toApp: number; conflicts: string[] }

export class Sync {
  private running: Promise<SyncReport> | null = null
  /** Пути, которые плагин сам только что записал: их изменение — не правка пользователя */
  private own = new Map<string, number>()

  constructor(private plugin: KolaPlugin) {}

  isOwnWrite(path: string) { const t = this.own.get(path); return !!t && Date.now() - t < 4000 }
  /** Заметку прямо сейчас печатают (открыта и менялась пользователем последние 2 секунды) — не пишем в неё, повторим в следующий раз */
  private userIsTyping(file: TFile) {
    if (this.isOwnWrite(file.path) || Date.now() - file.stat.mtime > 2000) return false
    return this.plugin.app.workspace.getLeavesOfType('markdown').some(l => (l.view as MarkdownView).file?.path === file.path)
  }
  private markOwn(path: string) { this.own.set(path, Date.now()) }

  /** Весь дневник за последние WINDOW_DAYS дней (при первом запуске — весь) и сводка дня. Параллельный вызов ждёт текущий */
  syncAll(): Promise<SyncReport> {
    if (!this.running) this.running = this.doSyncAll().finally(() => { this.running = null })
    return this.running
  }

  private async doSyncAll(): Promise<SyncReport> {
    const p = this.plugin, report: SyncReport = { toNotes: 0, toApp: 0, conflicts: [] }
    if (!p.api || !(await p.api.email())) return report
    const today = ymd(new Date())
    if (p.settings.diary) {
      const since = p.settings.fullSyncDone ? addDays(today, -WINDOW_DAYS) : '1900-01-01'
      const rows = await p.api.journal(since)
      if (p.api.journalReady) {
        const cfg = dailyConfig(p.app)
        const byDay = new Map(rows.map(r => [r.day, r]))
        const days = new Set(byDay.keys())
        for (const f of p.app.vault.getMarkdownFiles()) {
          const d = dayOfPath(cfg, f.path)
          if (d && d >= addDays(today, -WINDOW_DAYS) && d <= today) days.add(d)
        }
        for (const d of [...days].sort()) await this.syncDay(d, byDay.get(d) ?? null, report)
        p.settings.fullSyncDone = true
      }
    }
    await this.updateSummaries()
    await p.saveSettings()
    return report
  }

  /** Один день: после правки ежедневной заметки в Obsidian */
  async syncOneDay(day: string): Promise<SyncReport> {
    const p = this.plugin, report: SyncReport = { toNotes: 0, toApp: 0, conflicts: [] }
    if (!p.api || !p.settings.diary) return report
    if (this.running) await this.running
    const row = await p.api.journalDay(day)
    if (!p.api.journalReady) return report
    await this.syncDay(day, row, report)
    await p.saveSettings()
    return report
  }

  private async syncDay(day: string, row: JournalRow | null, report: SyncReport) {
    const p = this.plugin, cfg = dailyConfig(p.app)
    const last = p.settings.lastSynced[day] ?? null
    const db: DiaryState | null = row ? { text: row.text, mood: row.mood, favorite: row.favorite } : null
    let file = dailyFile(p.app, cfg, day)
    let fileState: DiaryState | null = null
    let section: string | null = null
    if (file) {
      const content = await p.app.vault.read(file)
      section = readSection(content, 'diary')
      // раздела нет (его ещё не было или его удалили вместе с метками) — текст считаем неизменённым, раздел допишем
      fileState = { text: section ?? last?.text ?? db?.text ?? '', ...readMoodFavorite(content) }
    }
    const r = reconcile(last, db, fileState)
    if (r.toDb) { await p.api!.saveJournal(day, r.toDb); report.toApp++ }
    const needFile = !!r.toFile || (!!file && section === null && !!normText(r.agreed.text))
    // заметку сейчас печатают: в базу правку отправили, а в заметку допишем в следующий раз (last не трогаем, чтобы повторить)
    if (needFile && file && this.userIsTyping(file)) return
    if (needFile) {
      const want = r.toFile ?? r.agreed
      file ??= await ensureDailyFile(p.app, cfg, day)
      await this.writeDiary(file, want, section === null || normText(section) !== normText(want.text), fileState)
      report.toNotes++
    }
    if (r.conflict) report.conflicts.push(day)
    p.settings.lastSynced[day] = r.agreed
  }

  private async writeDiary(file: TFile, s: DiaryState, textChanged: boolean, before: DiaryState | null) {
    const p = this.plugin
    this.markOwn(file.path)
    if (textChanged) await p.app.vault.process(file, c => writeSection(c, 'diary', s.text, p.settings.diaryHeading))
    if (!before || before.mood !== s.mood || before.favorite !== s.favorite) {
      this.markOwn(file.path)
      await p.app.fileManager.processFrontMatter(file, fm => {
        if (s.mood != null) fm.mood = s.mood; else delete fm.mood
        if (s.favorite) fm.favorite = true; else delete fm.favorite
      })
    }
  }

  /** Сводка за сегодня (заметка создаётся при необходимости) и один раз — итог вчерашнего дня */
  async updateSummaries() {
    const p = this.plugin
    if (!p.api || !p.settings.summary) return
    const today = ymd(new Date()), yesterday = addDays(today, -1)
    await this.writeSummary(today, true)
    if (p.settings.summaryFinalFor !== yesterday) {
      await this.writeSummary(yesterday, false)
      p.settings.summaryFinalFor = yesterday
    }
  }

  private async writeSummary(day: string, create: boolean) {
    const p = this.plugin, cfg = dailyConfig(p.app)
    let file = dailyFile(p.app, cfg, day)
    if (!file && !create) return
    const md = summaryMarkdown(await p.api!.daySummary(day))
    if (file && normText(readSection(await p.app.vault.read(file), 'summary')) === normText(md)) return
    if (file && this.userIsTyping(file)) return
    file ??= await ensureDailyFile(p.app, cfg, day)
    this.markOwn(file.path)
    await p.app.vault.process(file, c => writeSection(c, 'summary', md, p.settings.summaryHeading))
  }
}
