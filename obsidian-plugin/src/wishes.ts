// Желания KolaApp ↔ заметки в папке хранилища (в обе стороны).
//
// Формат заметки (имя файла = название желания, текст = «Заметка» желания):
//
//   ---
//   kola_wish: <id желания — плагин ставит сам>
//   price: 15000          # цена, BYN (необязательно)
//   link: https://…       # «Ссылка» (необязательно)
//   category: Купить      # категория (нет свойства — «Без категории»)
//   fulfilled: true       # «Исполнилось» (в базе — дата исполнения fulfilled_at; нет свойства — не исполнилось)
//   ---
//
//   Размер, цвет, почему хочется…
//
// Новая заметка без kola_wish в этой папке → в приложении появляется желание, id записывается в заметку.
// Трёхсторонне, как дневник (reconcile.ts): last — на чём сошлись в прошлый раз;
//   поменялось в одном месте — переносим; в обоих — побеждает приложение, версия из Obsidian сохраняется в подпапке «Конфликты».
// Удаления не синхронизируются: удалили заметку — желание остаётся в приложении (заново не создаётся), и наоборот.
import { Notice, TFile, normalizePath, parseYaml, stringifyYaml } from 'obsidian'
import type KolaPlugin from './main'
import type { WishFields } from './api'
import { normText } from './reconcile'

const safeName = (t: string) => t.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Желание'
const hashOf = (w: WishFields) => JSON.stringify([safeName(w.title), normText(w.note), w.link.trim(), w.price, w.category ?? null, w.fulfilled])

function toPrice(v: unknown): number | null {
  if (v == null || v === '') return null
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/** Заметка → желание (название — имя файла, остальное — из свойств и текста) */
function parseNote(content: string, basename: string): { id: string | null; w: WishFields } {
  const m = content.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/)
  let fm: Record<string, unknown> = {}
  if (m) { try { fm = (parseYaml(m[1]) as Record<string, unknown>) ?? {} } catch { /* битые свойства — считаем, что их нет */ } }
  const body = m ? content.replace(/\r\n/g, '\n').slice(m[0].length) : content
  const cat = fm.category ? String(fm.category).trim() : ''
  return {
    id: fm.kola_wish ? String(fm.kola_wish) : null,
    w: {
      title: basename, note: normText(body), link: fm.link ? String(fm.link) : '', price: toPrice(fm.price),
      category: cat && cat.toLowerCase() !== 'без категории' ? cat : null,
      fulfilled: fm.fulfilled === true || /^(true|да|yes)$/i.test(String(fm.fulfilled ?? '')),
    },
  }
}

/** Текст заметки: свойства остаются как были, меняется только то, что после них */
function setBody(content: string, note: string): string {
  const c = content.replace(/\r\n/g, '\n')
  const head = c.match(/^---\n[\s\S]*?\n---[ \t]*(?:\n|$)/)?.[0] ?? ''
  return head + (note.trim() ? (head ? '\n' : '') + note.trim() + '\n' : '')
}

export class WishSync {
  private running: Promise<void> | null = null
  private timer: number | undefined
  private warned = false
  private lastError = ''

  constructor(private plugin: KolaPlugin) {}

  folder() { return normalizePath(this.plugin.settings.wishesFolder.trim() || 'Желания') }
  /** Только заметки прямо в папке желаний; подпапки (там лежат копии при расхождении правок) не смотрим */
  inFolder(path: string) { const f = this.folder() + '/'; return path.startsWith(f) && path.endsWith('.md') && !path.slice(f.length).includes('/') }

  /** Правка файла в папке: синхронизируем после 3 секунд тишины */
  schedule() {
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.sync(false).catch(() => { /* нет сети — догоним при следующей синхронизации */ }), 3000)
  }

  /** Параллельный вызов ждёт текущий */
  sync(manual: boolean): Promise<void> {
    if (!this.running) this.running = this.run(manual).finally(() => { this.running = null })
    return this.running
  }

  private async run(manual: boolean) {
    const p = this.plugin, app = p.app, api = p.api
    if (!api || !p.settings.wishes || !(await api.email())) return
    const rows = await api.wishes()
    if (!api.wishesReady) {
      if (manual || !this.warned) new Notice('KolaApp: в базе не нашлась таблица желаний — проверьте имя таблицы в api.ts (WISH)')
      this.warned = true
      return
    }

    const folder = this.folder()
    if (!app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder).catch(() => { /* создали параллельно */ })

    const byId = new Map<string, { file: TFile; w: WishFields }>()
    const fresh: { file: TFile; w: WishFields }[] = []
    let busy = false
    for (const file of app.vault.getMarkdownFiles().filter(f => this.inFolder(f.path))) {
      const { id, w } = parseNote(await app.vault.read(file), file.basename)
      if (id) { if (!byId.has(id)) byId.set(id, { file, w }); continue }
      // новую заметку, которую ещё печатают, или «Без названия» пока не трогаем — повторим чуть позже
      if (Date.now() - file.stat.mtime < 3000 || /^(Без названия|Untitled)/i.test(file.basename)) { busy = true; continue }
      fresh.push({ file, w })
    }

    let toApp = 0, toNotes = 0
    const conflicts: string[] = [], errors: string[] = []
    const last = p.settings.wishesLast

    // 1) желания из приложения и уже связанные заметки
    for (const row of rows) {
      const { id, ...db } = row
      const f = byId.get(id)
      try {
      if (!f) {
        if (last[id]) continue // заметку удалили в Obsidian — желание в приложении остаётся, заново не создаём
        await this.createNote(id, db)
        last[id] = { hash: hashOf(db) }
        toNotes++
        continue
      }
      const hd = hashOf(db), hf = hashOf(f.w), hl = last[id]?.hash
      if (hd === hf) { last[id] = { hash: hd }; continue }
      if (hl === hf) { // менялось в приложении
        await this.writeNote(f.file, id, db)
        last[id] = { hash: hd }
        toNotes++
      } else if (hl === hd) { // менялось в Obsidian
        await api.saveWish(id, { ...f.w, title: safeName(f.w.title) })
        last[id] = { hash: hf }
        toApp++
      } else { // менялось и там, и там: побеждает приложение, версию из Obsidian сохраняем рядом
        await this.createNote(null, f.w, `${f.file.basename} (версия Obsidian)`, `${folder}/Конфликты`)
        await this.writeNote(f.file, id, db)
        last[id] = { hash: hd }
        conflicts.push(db.title)
      }
      } catch (e) { errors.push(`${db.title}: ${(e as Error).message}`) }
    }

    // 2) новые заметки без kola_wish → новые желания
    for (const { file, w } of fresh) {
      const wish = { ...w, title: safeName(w.title) }
      try {
        const id = await api.addWish(wish)
        await this.writeNote(file, id, wish)
        last[id] = { hash: hashOf(wish) }
        toApp++
      } catch (e) { errors.push(`${file.basename}: ${(e as Error).message}`) }
    }

    await p.saveSettings()
    if (busy) this.schedule()
    // одна заметка с ошибкой (например, ссылка не http/https) не мешает остальным; об одной и той же ошибке говорим один раз
    const text = errors.join('; ')
    if (text && (manual || text !== this.lastError)) new Notice(`KolaApp, желания: не получилось — ${text}`, 10_000)
    this.lastError = text
    if (conflicts.length) new Notice(`KolaApp: желание правили и в приложении, и в заметке (${conflicts.join(', ')}). Версия из Obsidian сохранена в подпапке «Конфликты».`, 10_000)
    else if (manual) new Notice(toApp || toNotes ? `KolaApp, желания: в заметки — ${toNotes}, в приложение — ${toApp}` : 'KolaApp: желания уже совпадают')
  }

  // ---------- файлы ----------
  private uniquePath(name: string, dir = this.folder()) {
    const base = `${dir}/${safeName(name)}`
    let path = `${base}.md`, i = 2
    while (this.plugin.app.vault.getAbstractFileByPath(path)) path = `${base} ${i++}.md`
    return path
  }

  private async createNote(id: string | null, w: WishFields, name = w.title, dir = this.folder()) {
    const fm: Record<string, unknown> = {}
    if (id) fm.kola_wish = id
    if (w.price != null) fm.price = w.price
    if (w.link) fm.link = w.link
    if (w.category) fm.category = w.category
    if (w.fulfilled) fm.fulfilled = true
    if (!this.plugin.app.vault.getAbstractFileByPath(dir)) await this.plugin.app.vault.createFolder(dir).catch(() => { /* создали параллельно */ })
    const path = this.uniquePath(name, dir)
    this.plugin.sync.markOwn(path)
    const head = Object.keys(fm).length ? `---\n${stringifyYaml(fm)}---\n` : ''
    await this.plugin.app.vault.create(path, head + (w.note.trim() ? (head ? '\n' : '') + w.note.trim() + '\n' : ''))
  }

  /** Привести существующую заметку к состоянию w; чужие свойства заметки не трогаем */
  private async writeNote(file: TFile, id: string, w: WishFields) {
    const app = this.plugin.app, sync = this.plugin.sync
    sync.markOwn(file.path)
    await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
      fm.kola_wish = id
      if (w.price != null) fm.price = w.price; else delete fm.price
      if (w.link) fm.link = w.link; else delete fm.link
      if (w.category) fm.category = w.category; else delete fm.category
      if (w.fulfilled) fm.fulfilled = true; else delete fm.fulfilled
    })
    sync.markOwn(file.path)
    await app.vault.process(file, c => setBody(c, w.note))
    const to = `${this.folder()}/${safeName(w.title)}.md`
    if (file.basename !== safeName(w.title) && !app.vault.getAbstractFileByPath(to)) {
      sync.markOwn(to)
      await app.fileManager.renameFile(file, to)
    }
  }
}
