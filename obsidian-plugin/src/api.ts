// Доступ к данным KolaApp из Obsidian: тот же Supabase, тот же вход, те же таблицы и функции, что у приложения.
// Права проверяет сама база (RLS): плагин видит только данные вошедшего пользователя.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { dayBounds, type DaySummary, type KolaQuery } from './format'
import type { DiaryState } from './reconcile'
import type { CalEvent } from './calendarModel'

export interface Sphere { id: string; name: string; color: string }
export interface Project { id: string; name: string; sphere_id: string }
export interface Habit { id: string; name: string; kind: 'plain' | 'count' | 'timer'; target_value: number | null }
export interface KTask {
  id: string; title: string; status: 'inbox' | 'planned' | 'done'
  sphere_id: string | null; project_id: string | null; due_date: string | null; start_time: string | null
  estimate_minutes: number | null; done_at: string | null; tags?: string[]
}
export interface Running { id: string; started_at: string; title: string; task_id: string | null; habit_id: string | null; sphere_id: string | null }
export interface JournalRow extends DiaryState { day: string; updated_at: string }
/** Желание KolaApp (вкладка «Желания»): название, заметка, ссылка, цена в BYN, категория, «Исполнилось» */
export interface WishFields { title: string; note: string; link: string; price: number | null; category: string | null; fulfilled: boolean }
export interface WishRow extends WishFields { id: string }
export interface GoogleCalendar { id: string; summary: string; primary: boolean; writable: boolean; color?: string | null }
export interface GoogleStatus { configured: boolean; connected: boolean; email: string | null; calendars: GoogleCalendar[]; can_list_calendars: boolean; last_error: string | null }

/** Хранилище сессии входа: плагин держит его в своих настройках */
export interface SessionStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

type Res<T> = { data: T | null; error: { message: string; code?: string } | null }
function ok<T>(r: Res<T>): T { if (r.error) throw new Error(r.error.message); return r.data as T }
const missingColumn = (e: { message: string } | null, col: string) => !!e && e.message.includes(col)
const missingTable = (e: { message: string; code?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find the table/i.test(e.message))

/** Таблица и колонки желаний в Supabase — если в базе они называются иначе, поправь только здесь */
const WISH = { table: 'wishes', title: 'title', note: 'note', link: 'url', price: 'price', category: 'category', fulfilled: 'fulfilled_at' }
const wishFromDb = (r: Record<string, unknown>): WishRow => {
  const price = r[WISH.price] == null || r[WISH.price] === '' ? null : Number(r[WISH.price])
  return {
    id: String(r.id), title: String(r[WISH.title] ?? ''), note: String(r[WISH.note] ?? ''), link: String(r[WISH.link] ?? ''),
    price: price != null && Number.isFinite(price) ? price : null,
    category: r[WISH.category] ? String(r[WISH.category]) : null, fulfilled: !!r[WISH.fulfilled],
  }
}
/** Без «Исполнилось»: в базе это дата исполнения (fulfilled_at), её ставим отдельно, чтобы не затирать старую */
const wishToDb = (w: WishFields) => ({
  [WISH.title]: w.title, [WISH.note]: w.note || null, [WISH.link]: w.link || null, [WISH.price]: w.price, [WISH.category]: w.category,
})

const TASK_BASE = 'id,title,status,sphere_id,project_id,due_date,start_time,estimate_minutes,done_at'

export class KolaApi {
  private sb: SupabaseClient
  /** Необязательные колонки задач (их добавляют SQL-патчи): пока колонки нет, плагин её не трогает */
  private has = { tags: true, obsidian_link: true }
  journalReady = true
  wishesReady = true
  private refs: { at: number; spheres: Sphere[]; projects: Project[]; habits: Habit[] } | null = null

  constructor(url: string, key: string, store: SessionStore) {
    this.sb = createClient(url, key, {
      auth: { storage: store, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'kolaapp-auth' },
    })
  }

  // ---------- вход ----------
  async email(): Promise<string | null> { return (await this.sb.auth.getSession()).data.session?.user.email ?? null }
  async signIn(email: string, password: string) {
    const r = await this.sb.auth.signInWithPassword({ email, password })
    if (r.error) throw new Error(r.error.message)
    this.refs = null
  }
  async signOut() { await this.sb.auth.signOut(); this.refs = null }

  // ---------- справочники: сферы, проекты, привычки (кешируем на минуту) ----------
  async references(force = false) {
    if (!force && this.refs && Date.now() - this.refs.at < 60_000) return this.refs
    const [s, p, h] = await Promise.all([
      this.sb.from('spheres').select('id,name,color').order('position'),
      this.sb.from('projects').select('id,name,sphere_id'),
      this.sb.from('habits').select('id,name,kind,target_value'),
    ])
    this.refs = { at: Date.now(), spheres: ok(s) as Sphere[], projects: ok(p) as Project[], habits: ok(h) as Habit[] }
    return this.refs
  }

  // ---------- задачи ----------
  private taskCols() { return TASK_BASE + (this.has.tags ? ',tags' : '') }

  /** Задачи для блока ```kola```; message — почему список пуст не из-за отсутствия задач (например, проект не найден) */
  async tasks(q: KolaQuery): Promise<{ tasks: KTask[]; message?: string }> {
    const { spheres, projects } = await this.references()
    const byName = <T extends { name: string }>(list: T[], name: string) => {
      const n = name.trim().toLowerCase()
      const exact = list.filter(x => x.name.trim().toLowerCase() === n)
      return exact.length ? exact : list.filter(x => x.name.toLowerCase().includes(n))
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      let qb = this.sb.from('tasks').select(this.taskCols())
      if (q.project) {
        const ids = byName(projects, q.project).map(p => p.id)
        if (!ids.length) return { tasks: [], message: `Проект «${q.project}» не найден` }
        qb = qb.in('project_id', ids)
      }
      if (q.sphere) {
        const ids = byName(spheres, q.sphere).map(s => s.id)
        if (!ids.length) return { tasks: [], message: `Сфера «${q.sphere}» не найдена` }
        qb = qb.in('sphere_id', ids)
      }
      if (q.tag) {
        if (!this.has.tags) return { tasks: [], message: 'Теги в базе не включены (planner_tags.sql)' }
        qb = qb.contains('tags', [q.tag])
      }
      if (q.inbox) qb = qb.eq('status', 'inbox')
      if (q.range) {
        const { from, to, overdue } = q.range
        qb = overdue
          ? qb.or(`and(due_date.gte.${from},due_date.lte.${to}),and(due_date.lt.${from},status.neq.done)`)
          : qb.gte('due_date', from).lte('due_date', to)
      }
      if (!q.showDone) qb = qb.neq('status', 'done')
      const r = await qb.order('due_date', { ascending: true, nullsFirst: false }).order('start_time', { ascending: true, nullsFirst: false }).limit(300)
      if (missingColumn(r.error, 'tags') && this.has.tags) { this.has.tags = false; continue }
      return { tasks: ok(r as Res<KTask[]>) }
    }
    return { tasks: [] }
  }

  /** Потрачено секунд по задачам: все записи времени (идущий таймер — до текущей секунды) */
  async spentSeconds(ids: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>()
    for (let i = 0; i < ids.length; i += 100) {
      const rows = ok(await this.sb.from('time_entries').select('task_id,started_at,ended_at').in('task_id', ids.slice(i, i + 100))) as { task_id: string; started_at: string; ended_at: string | null }[]
      for (const e of rows) {
        const sec = ((e.ended_at ? Date.parse(e.ended_at) : Date.now()) - Date.parse(e.started_at)) / 1000
        out.set(e.task_id, (out.get(e.task_id) ?? 0) + Math.max(0, sec))
      }
    }
    return out
  }

  /** Отметить выполненной или вернуть в работу — как в приложении (дату выполнения ставит база) */
  async setDone(t: KTask, done: boolean) {
    const status = done ? 'done' : t.due_date || t.sphere_id ? 'planned' : 'inbox'
    ok(await this.sb.from('tasks').update({ status }).eq('id', t.id))
  }

  /** Новая задача во «Входящих»; link — ссылка obsidian:// на заметку (если в базе есть колонка obsidian_link — туда, иначе в описание) */
  async addInboxTask(title: string, tags: string[], link: string, noteName: string): Promise<string> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const row: Record<string, unknown> = { title, status: 'inbox' }
      if (tags.length && this.has.tags) row.tags = tags
      if (this.has.obsidian_link) row.obsidian_link = link
      else row.note = `Из заметки Obsidian «${noteName}»: ${link}`
      const r = await this.sb.from('tasks').insert(row).select('id').single()
      if (missingColumn(r.error, 'obsidian_link') && this.has.obsidian_link) { this.has.obsidian_link = false; continue }
      if (missingColumn(r.error, 'tags') && this.has.tags) { this.has.tags = false; continue }
      return (ok(r) as { id: string }).id
    }
    throw new Error('Не получилось создать задачу')
  }

  // ---------- таймер ----------
  async running(): Promise<Running | null> {
    const r = ok(await this.sb.from('time_entries').select('id,task_id,habit_id,sphere_id,started_at').is('ended_at', null).order('started_at', { ascending: false }).limit(1)) as Omit<Running, 'title'>[]
    const e = r[0]
    if (!e) return null
    let title = 'Таймер'
    if (e.task_id) title = (ok(await this.sb.from('tasks').select('title').eq('id', e.task_id).maybeSingle()) as { title: string } | null)?.title ?? 'Задача'
    else {
      const refs = await this.references()
      title = (e.habit_id && refs.habits.find(h => h.id === e.habit_id)?.name) || (e.sphere_id && refs.spheres.find(s => s.id === e.sphere_id)?.name) || title
    }
    return { ...e, title }
  }
  async startTimer(taskId: string) { ok(await this.sb.rpc('start_timer', { p_task: taskId, p_habit: null, p_sphere: null, p_project: null })) }
  async stopTimer() { ok(await this.sb.rpc('stop_timer')) }

  // ---------- дневник ----------
  /** Записи дневника начиная с дня since; journalReady = false — в базе ещё нет дневника (planner_journal.sql) */
  async journal(since: string): Promise<JournalRow[]> {
    const r = await this.sb.from('journal_entries').select('day,text,mood,favorite,updated_at').gte('day', since).order('day')
    if (missingTable(r.error)) { this.journalReady = false; return [] }
    this.journalReady = true
    return (ok(r) as (Omit<JournalRow, 'text'> & { text: string | null })[]).map(x => ({ ...x, text: x.text ?? '' }))
  }
  async journalDay(day: string): Promise<JournalRow | null> {
    const r = await this.sb.from('journal_entries').select('day,text,mood,favorite,updated_at').eq('day', day).maybeSingle()
    if (missingTable(r.error)) { this.journalReady = false; return null }
    const x = ok(r) as (Omit<JournalRow, 'text'> & { text: string | null }) | null
    return x ? { ...x, text: x.text ?? '' } : null
  }
  async saveJournal(day: string, s: DiaryState) {
    ok(await this.sb.from('journal_entries').upsert({ day, text: s.text.trim() ? s.text : null, mood: s.mood, favorite: s.favorite }, { onConflict: 'user_id,day' }))
  }

  // ---------- желания ----------
  /** Все желания; wishesReady = false — таблицы желаний в базе нет */
  async wishes(): Promise<WishRow[]> {
    const r = await this.sb.from(WISH.table).select('*')
    if (missingTable(r.error)) { this.wishesReady = false; return [] }
    this.wishesReady = true
    return (ok(r as Res<Record<string, unknown>[]>) ?? []).map(wishFromDb)
  }
  async addWish(w: WishFields): Promise<string> {
    const r = await this.sb.from(WISH.table).insert({ ...wishToDb(w), [WISH.fulfilled]: w.fulfilled ? new Date().toISOString() : null } as never).select('id').single()
    return String((ok(r) as { id: string }).id)
  }
  async saveWish(id: string, w: WishFields) {
    ok(await this.sb.from(WISH.table).update(w.fulfilled ? wishToDb(w) : { ...wishToDb(w), [WISH.fulfilled]: null }).eq('id', id))
    // уже исполненному желанию дату не меняем: ставим её только если её не было
    if (w.fulfilled) ok(await this.sb.from(WISH.table).update({ [WISH.fulfilled]: new Date().toISOString() }).eq('id', id).is(WISH.fulfilled, null))
  }

  // ---------- Google Календарь (через функцию google-sync приложения: второй раз входить в Google не нужно) ----------
  private google: { at: number; status: GoogleStatus } | null = null

  private async googleCall<T>(body: Record<string, unknown>): Promise<T> {
    const r = await this.sb.functions.invoke('google-sync', { body })
    if (r.error) {
      let msg = r.error.message
      try { const j = await (r.error as { context?: Response }).context?.json(); if (j?.error) msg = String(j.error) } catch { /* ответ не JSON — оставляем общий текст */ }
      if (/Неизвестное действие: events/.test(msg)) msg = 'Функцию google-sync нужно обновить в Supabase (supabase functions deploy google-sync)'
      throw new Error(msg)
    }
    return r.data as T
  }
  /** Подключён ли Google и какие у аккаунта календари (кешируем на 5 минут) */
  async googleStatus(force = false): Promise<GoogleStatus> {
    if (!force && this.google && Date.now() - this.google.at < 5 * 60_000) return this.google.status
    const status = await this.googleCall<GoogleStatus>({ action: 'status' })
    this.google = { at: Date.now(), status }
    return status
  }
  /** События выбранных календарей за период (не больше 62 дней) */
  async googleEvents(timeMin: string, timeMax: string, calendarIds: string[]): Promise<{ events: CalEvent[]; errors: { calendar_id: string; error: string }[] }> {
    return this.googleCall({ action: 'events', time_min: timeMin, time_max: timeMax, calendar_ids: calendarIds })
  }

  // ---------- сводка дня ----------
  async daySummary(day: string): Promise<DaySummary> {
    const { from, to } = dayBounds(day)
    const refs = await this.references()
    const sphereName = (id: string | null) => (id ? refs.spheres.find(s => s.id === id)?.name ?? null : null)
    const [doneRes, teRes, hdRes] = await Promise.all([
      this.sb.from('tasks').select('id,title,sphere_id').eq('status', 'done').gte('done_at', from).lt('done_at', to).order('done_at'),
      // только законченное время: с идущим таймером сводка менялась бы каждую синхронизацию и заметка перезаписывалась бы зря
      this.sb.from('time_entries').select('task_id,sphere_id,started_at,ended_at').gte('started_at', from).lt('started_at', to).not('ended_at', 'is', null),
      this.sb.rpc('habit_days', { p_from: day, p_to: day }),
    ])
    const done = ok(doneRes) as { id: string; title: string; sphere_id: string | null }[]
    const entries = ok(teRes) as { task_id: string | null; sphere_id: string | null; started_at: string; ended_at: string | null }[]
    const bySphere = new Map<string, number>(), byTask = new Map<string, number>()
    for (const e of entries) {
      const min = Math.max(0, ((e.ended_at ? Date.parse(e.ended_at) : Date.now()) - Date.parse(e.started_at)) / 60000)
      const name = sphereName(e.sphere_id) ?? 'Без сферы'
      bySphere.set(name, (bySphere.get(name) ?? 0) + min)
      if (e.task_id) byTask.set(e.task_id, (byTask.get(e.task_id) ?? 0) + min)
    }
    const days = (hdRes.error ? [] : (hdRes.data as { habit_id: string; value: number; target: number; done: boolean; scheduled: boolean }[]))
      .filter(d => d.scheduled || d.value > 0)
    return {
      done: done.map(t => ({ title: t.title, sphere: sphereName(t.sphere_id), minutes: Math.round(byTask.get(t.id) ?? 0) })),
      time: [...bySphere].map(([name, minutes]) => ({ name, minutes: Math.round(minutes) })),
      habits: days.flatMap(d => {
        const h = refs.habits.find(x => x.id === d.habit_id)
        if (!h) return []
        const text = h.kind === 'plain' ? '' : h.kind === 'timer' ? `${d.value} / ${d.target} мин` : `${d.value} / ${d.target}`
        return [{ name: h.name, text, done: d.done }]
      }),
    }
  }
}
