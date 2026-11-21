// Проверки «чистой» логики плагина (без Obsidian и сети): node --test test/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readSection, writeSection, frontmatterText } from '../src/sections.ts'
import { reconcile, CONFLICT_NOTE, type DiaryState } from '../src/reconcile.ts'
import { parseQuery, summaryMarkdown, lineToTitle, fmtMinutes, fmtClock, addDays, weekStart } from '../src/format.ts'
import { parseTags } from '../../src/lib/tags.ts'

const S = (text: string, mood: number | null = null, favorite = false): DiaryState => ({ text, mood, favorite })

test('раздел: добавляется в конец под заголовком и читается обратно', () => {
  const note = '---\nmood: 3\n---\n# 21 ноября\n\nСвои мысли.\n'
  const out = writeSection(note, 'diary', 'Хороший день', 'Дневник')
  assert.match(out, /Свои мысли\.\n\n## Дневник\n<!-- kola:diary -->\nХороший день\n<!-- \/kola:diary -->\n$/)
  assert.equal(readSection(out, 'diary'), 'Хороший день')
})

test('раздел: замена не трогает текст до и после меток', () => {
  const note = 'до\n<!-- kola:diary -->\nстарое\n<!-- /kola:diary -->\nпосле\n'
  const out = writeSection(note, 'diary', 'новое\nвторая строка', 'Дневник')
  assert.equal(out, 'до\n<!-- kola:diary -->\nновое\nвторая строка\n<!-- /kola:diary -->\nпосле\n')
  assert.equal(readSection(out, 'diary'), 'новое\nвторая строка')
  assert.equal(readSection('без меток', 'diary'), null)
})

test('раздел: пустой текст и CRLF', () => {
  const out = writeSection('a\r\n<!-- kola:x -->\r\nb\r\n<!-- /kola:x -->\r\n', 'x', '', '')
  assert.equal(readSection(out, 'x'), '')
  assert.equal(frontmatterText('---\r\nmood: 4\r\nfavorite: true\r\n---\r\nтекст'), 'mood: 4\nfavorite: true')
  assert.equal(frontmatterText('просто текст'), null)
})

test('сведение: заметки нет — пишем в неё запись из приложения', () => {
  const r = reconcile(null, S('из приложения', 4), null)
  assert.deepEqual(r.toFile, S('из приложения', 4))
  assert.equal(r.toDb, undefined)
  assert.deepEqual(reconcile(null, null, null), { agreed: S(''), conflict: false })
})

test('сведение: правка только в одном месте переносится во второе', () => {
  const last = S('утро', 3)
  const fromApp = reconcile(last, S('утро и вечер', 3), S('утро', 3))
  assert.deepEqual(fromApp.toFile, S('утро и вечер', 3)); assert.equal(fromApp.toDb, undefined)
  const fromNote = reconcile(last, S('утро', 3), S('утро, правка в Obsidian', 3))
  assert.deepEqual(fromNote.toDb, S('утро, правка в Obsidian', 3)); assert.equal(fromNote.toFile, undefined)
  const moodInNote = reconcile(last, S('утро', 3), S('утро', 5, true))
  assert.deepEqual(moodInNote.toDb, S('утро', 5, true))
})

test('сведение: всё совпадает — ничего не пишем', () => {
  const r = reconcile(S('a', 2), S('a', 2), S('a  \n', 2))
  assert.equal(r.toDb, undefined); assert.equal(r.toFile, undefined); assert.equal(r.conflict, false)
})

test('сведение: текст поменяли в обоих местах — сохраняются обе версии', () => {
  const r = reconcile(S('было'), S('из приложения'), S('из Obsidian'))
  assert.equal(r.conflict, true)
  assert.equal(r.agreed.text, `из приложения\n\n---\n${CONFLICT_NOTE}\n\nиз Obsidian`)
  assert.ok(r.toDb && r.toFile)
  // после этого обе стороны совпадают — следующая синхронизация ничего не делает
  const again = reconcile(r.agreed, r.agreed, r.agreed)
  assert.equal(again.toDb, undefined); assert.equal(again.toFile, undefined)
})

test('сведение: первая синхронизация — непустое побеждает пустое', () => {
  assert.deepEqual(reconcile(null, null, S('только в заметке')).toDb, S('только в заметке'))
  assert.equal(reconcile(null, null, S('')).toDb, undefined)
})

test('блок kola: параметры и значения по умолчанию', () => {
  const today = '2026-11-21'
  const empty = parseQuery('', today)
  assert.deepEqual(empty.range, { from: today, to: today, overdue: true }); assert.equal(empty.label, 'Сегодня')
  const q = parseQuery('проект: Курс по Vue\nтег: #Покупки\nвыполненные: да\nчто-то непонятное', today)
  assert.equal(q.project, 'Курс по Vue'); assert.equal(q.tag, 'покупки'); assert.equal(q.showDone, true)
  assert.equal(q.range, undefined); assert.deepEqual(q.unknown, ['что-то непонятное'])
  assert.deepEqual(parseQuery('день: неделя', today).range, { from: '2026-11-16', to: '2026-11-22', overdue: false })
  assert.deepEqual(parseQuery('day: tomorrow', today).range, { from: '2026-11-22', to: '2026-11-22', overdue: false })
  assert.equal(parseQuery('входящие', today).inbox, true)
})

test('сводка дня', () => {
  const md = summaryMarkdown({
    done: [{ title: 'Тренировка', sphere: 'Здоровье и Тело', minutes: 45 }],
    time: [{ name: 'Развитие', minutes: 30 }, { name: 'Здоровье и Тело', minutes: 45 }],
    habits: [{ name: 'Вода', text: '6 / 8', done: false }, { name: 'Растяжка', text: '', done: true }],
  })
  assert.equal(md, [
    '**Сделано (1)**', '- Тренировка · Здоровье и Тело · 45 мин', '',
    '**Время: 1 ч 15 мин**', '- Здоровье и Тело — 45 мин', '- Развитие — 30 мин', '',
    '**Привычки: 1 из 2**', '- ○ Вода — 6 / 8', '- ✓ Растяжка',
  ].join('\n'))
  assert.match(summaryMarkdown({ done: [], time: [], habits: [] }), /ничего не отмечено/)
})

test('задача из строки', () => {
  assert.equal(lineToTitle('- [ ] Позвонить ветеринару #киса'), 'Позвонить ветеринару #киса')
  assert.equal(lineToTitle('  3. Купить корм [↗ KolaApp](https://x/?task=1)'), 'Купить корм')
  assert.deepEqual(parseTags('Позвонить ветеринару #киса'), { title: 'Позвонить ветеринару', tags: ['киса'] })
})

test('время и даты', () => {
  assert.equal(fmtMinutes(90), '1 ч 30 мин'); assert.equal(fmtMinutes(45), '45 мин'); assert.equal(fmtMinutes(120), '2 ч')
  assert.equal(fmtClock(65), '01:05'); assert.equal(fmtClock(3725), '1:02:05')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01'); assert.equal(weekStart('2026-11-22'), '2026-11-16')
})
