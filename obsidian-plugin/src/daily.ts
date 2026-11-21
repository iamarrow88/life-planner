// Ежедневные заметки Obsidian: где лежат (настройки встроенного плагина «Ежедневные заметки»),
// как создать заметку дня по шаблону, как прочитать и записать раздел дневника и свойства.
import { App, TFile, moment, normalizePath, parseYaml } from 'obsidian'
import { frontmatterText, readSection, writeSection } from './sections'

export interface DailyConfig { folder: string; format: string; template: string }

/** Настройки встроенного плагина «Ежедневные заметки» (папка, формат имени, шаблон); по умолчанию — ГГГГ-ММ-ДД в корне */
export function dailyConfig(app: App): DailyConfig {
  // встроенные плагины не входят в официальное API, но их настройки лежат здесь много лет
  const opts = (app as unknown as { internalPlugins?: { getPluginById?(id: string): { instance?: { options?: Partial<DailyConfig> } } | null } })
    .internalPlugins?.getPluginById?.('daily-notes')?.instance?.options ?? {}
  return { folder: (opts.folder ?? '').trim().replace(/^\/+|\/+$/g, ''), format: (opts.format ?? '').trim() || 'YYYY-MM-DD', template: (opts.template ?? '').trim() }
}

export function dailyPath(cfg: DailyConfig, day: string): string {
  const name = moment(day, 'YYYY-MM-DD').format(cfg.format)
  return normalizePath(`${cfg.folder ? cfg.folder + '/' : ''}${name}.md`)
}

/** День заметки по её пути; null — это не ежедневная заметка */
export function dayOfPath(cfg: DailyConfig, path: string): string | null {
  const prefix = cfg.folder ? cfg.folder + '/' : ''
  if (!path.endsWith('.md') || (prefix && !path.startsWith(prefix))) return null
  const m = moment(path.slice(prefix.length, -3), cfg.format, true)
  return m.isValid() ? m.format('YYYY-MM-DD') : null
}

export function dailyFile(app: App, cfg: DailyConfig, day: string): TFile | null {
  const f = app.vault.getAbstractFileByPath(dailyPath(cfg, day))
  return f instanceof TFile ? f : null
}

/** Заметка дня: найти или создать по шаблону (как это делает Obsidian: {{date}}, {{date:ФОРМАТ}}, {{time}}, {{title}}) */
export async function ensureDailyFile(app: App, cfg: DailyConfig, day: string): Promise<TFile> {
  const existing = dailyFile(app, cfg, day)
  if (existing) return existing
  const path = dailyPath(cfg, day)
  const dir = path.split('/').slice(0, -1).join('/')
  if (dir && !app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir).catch(() => { /* папку могли создать параллельно */ })
  let body = ''
  if (cfg.template) {
    const tpl = app.vault.getAbstractFileByPath(normalizePath(cfg.template.endsWith('.md') ? cfg.template : cfg.template + '.md'))
    if (tpl instanceof TFile) {
      const m = moment(day, 'YYYY-MM-DD'), title = path.split('/').pop()!.replace(/\.md$/, '')
      body = (await app.vault.read(tpl))
        .replace(/{{\s*date\s*:\s*([^}]+?)\s*}}/gi, (_, f: string) => m.format(f))
        .replace(/{{\s*time\s*:\s*([^}]+?)\s*}}/gi, (_, f: string) => moment().format(f))
        .replace(/{{\s*date\s*}}/gi, m.format(cfg.format))
        .replace(/{{\s*time\s*}}/gi, moment().format('HH:mm'))
        .replace(/{{\s*title\s*}}/gi, title)
    }
  }
  return app.vault.create(path, body)
}

/** Свойства заметки, которые плагин понимает: настроение 1–5 и ♥ */
export function readMoodFavorite(content: string): { mood: number | null; favorite: boolean } {
  const yaml = frontmatterText(content)
  if (!yaml) return { mood: null, favorite: false }
  let fm: Record<string, unknown> = {}
  try { fm = (parseYaml(yaml) as Record<string, unknown>) ?? {} } catch { /* битые свойства — считаем, что их нет */ }
  const n = Number(fm.mood)
  return { mood: Number.isInteger(n) && n >= 1 && n <= 5 ? n : null, favorite: fm.favorite === true || fm.favorite === 'true' }
}

export { readSection, writeSection }
