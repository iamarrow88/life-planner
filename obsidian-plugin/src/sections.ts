// Разделы заметки, которыми управляет плагин: текст между невидимыми метками
//   <!-- kola:diary --> … <!-- /kola:diary -->
// Всё до и после меток плагин не трогает. Метки не видны в режиме чтения Obsidian.

const start = (name: string) => `<!-- kola:${name} -->`
const end = (name: string) => `<!-- /kola:${name} -->`
const nl = (s: string) => s.replace(/\r\n/g, '\n')

/** Текст раздела без меток и крайних пустых строк; null — раздела в заметке нет */
export function readSection(content: string, name: string): string | null {
  const c = nl(content)
  const a = c.indexOf(start(name))
  if (a < 0) return null
  const from = a + start(name).length
  const b = c.indexOf(end(name), from)
  if (b < 0) return null
  return c.slice(from, b).replace(/^\n+|\s+$/g, '')
}

/**
 * Записать раздел. Если меток ещё нет — раздел добавляется в конец заметки под заголовком heading.
 * Возвращает новый текст заметки (тот же, если ничего не изменилось).
 */
export function writeSection(content: string, name: string, body: string, heading: string): string {
  const c = nl(content)
  const inner = body.trim() ? `\n${body.trim()}\n` : '\n'
  const a = c.indexOf(start(name))
  const b = a < 0 ? -1 : c.indexOf(end(name), a)
  if (a >= 0 && b >= 0) return c.slice(0, a + start(name).length) + inner + c.slice(b)
  const block = `${heading ? `## ${heading}\n` : ''}${start(name)}${inner}${end(name)}\n`
  const base = c.replace(/\s+$/, '')
  return base ? `${base}\n\n${block}` : block
}

/** Свойства (frontmatter) заметки как текст YAML без разделителей ---; null — свойств нет */
export function frontmatterText(content: string): string | null {
  const m = nl(content).match(/^---\n([\s\S]*?)\n---(?:\n|$)/)
  return m ? m[1] : null
}
