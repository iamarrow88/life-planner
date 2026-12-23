import type { Task } from '../types'

/** Задачи проекта: разовые двигают круг прогресса, повторяющиеся идут отдельным блоком и в прогресс не входят */
export function projectTasks(tasks: Task[], projectId: string) {
  const all = tasks.filter(t => t.project_id === projectId)
  const single = all.filter(t => !t.recurrence_id)
  const open = single.filter(t => t.status !== 'done')
  const done = single.filter(t => t.status === 'done')
  // повторы создаются на месяц вперёд: от каждого показываем только ближайшую невыполненную задачу
  const next = new Map<string, Task>()
  for (const t of all) {
    if (!t.recurrence_id || t.status === 'done') continue
    const cur = next.get(t.recurrence_id)
    if (!cur || (t.due_date ?? '9999') < (cur.due_date ?? '9999')) next.set(t.recurrence_id, t)
  }
  const repeating = [...next.values()].sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
  /** null — в проекте только повторяющиеся: заполнять нечего */
  const progress = single.length ? done.length / single.length : all.length ? null : 0
  return { open, done, repeating, progress }
}
