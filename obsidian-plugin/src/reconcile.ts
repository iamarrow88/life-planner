// Сведение записи дневника из двух мест: база KolaApp и ежедневная заметка Obsidian.
// Трёхсторонне: last — то, на чём обе стороны сошлись при прошлой синхронизации.
//   * поменялось только в одном месте — переносим во второе;
//   * поменялось в обоих и по-разному: у текста сохраняем обе версии (ничего не теряется, но видно расхождение),
//     у настроения и ♥ побеждает приложение.

export interface DiaryState { text: string; mood: number | null; favorite: boolean }

export const EMPTY: DiaryState = { text: '', mood: null, favorite: false }
export const CONFLICT_NOTE = '*Правки разошлись. Версия из Obsidian:*'

export const normText = (s: string | null | undefined) => (s ?? '').replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim()
export const sameState = (a: DiaryState, b: DiaryState) => normText(a.text) === normText(b.text) && a.mood === b.mood && a.favorite === b.favorite
export const isEmpty = (s: DiaryState) => !normText(s.text) && s.mood == null && !s.favorite

export interface Reconciled {
  /** Что записать в базу (undefined — в базе уже так) */
  toDb?: DiaryState
  /** Что записать в заметку (undefined — в заметке уже так) */
  toFile?: DiaryState
  /** На чём сошлись: запомнить как last */
  agreed: DiaryState
  /** Текст менялся в обоих местах — в записи теперь обе версии */
  conflict: boolean
}

function pick<T>(last: T, db: T, file: T, eq: (a: T, b: T) => boolean): { value: T; clash: boolean } {
  if (eq(db, file)) return { value: db, clash: false }
  if (eq(db, last)) return { value: file, clash: false }   // поменяли только в заметке
  if (eq(file, last)) return { value: db, clash: false }   // поменяли только в приложении
  return { value: db, clash: true }
}

/**
 * db — запись в базе (null — записи нет), file — раздел в заметке (null — заметки или раздела нет).
 * Заметки нет: она нужна, только если в базе есть что писать.
 */
export function reconcile(last: DiaryState | null, db: DiaryState | null, file: DiaryState | null): Reconciled {
  const d = db ?? EMPTY
  if (!file) {
    if (isEmpty(d)) return { agreed: d, conflict: false }
    return { toFile: d, agreed: d, conflict: false }
  }
  const l = last ?? EMPTY
  const textEq = (a: string, b: string) => normText(a) === normText(b)
  const t = pick(l.text, d.text, file.text, textEq)
  const text = t.clash ? `${normText(d.text)}\n\n---\n${CONFLICT_NOTE}\n\n${normText(file.text)}` : normText(t.value)
  const mood = pick(l.mood, d.mood, file.mood, (a, b) => a === b).value
  const favorite = pick(l.favorite, d.favorite, file.favorite, (a, b) => a === b).value
  const agreed: DiaryState = { text, mood, favorite }
  return {
    toDb: sameState(agreed, d) || (db === null && isEmpty(agreed)) ? undefined : agreed,
    toFile: sameState(agreed, file) ? undefined : agreed,
    agreed,
    conflict: t.clash,
  }
}
