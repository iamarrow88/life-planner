import type { Directive } from 'vue'

// Перетаскивание элементов списка за «ручку» или долгим нажатием на строку (мышь и палец), без внешних библиотек.
// Контейнер: прямые потомки с data-id; внутри потомка — ручка data-drag-handle или строка с data-long-press.
const HOLD = 350, SLOP = 8
// getDrop — необязательно: отпустили над элементом с data-day (например, днём полосы недели) — вместо смены порядка вызывается он.
export function dragSort(container: HTMLElement, getCb: () => ((ids: string[]) => void) | undefined, getDrop?: () => ((id: string, day: string) => void) | undefined): () => void {
  type Drag = { el: HTMLElement; list: HTMLElement[]; rects: DOMRect[]; from: number; to: number; startY: number; handle: Element; pointerId: number; over: HTMLElement | null; arrow: HTMLElement | null; arrowTimer?: number }
  let d: Drag | null = null
  const items = () => [...container.children].filter((x): x is HTMLElement => x instanceof HTMLElement && !!x.dataset.id)

  function clear() {
    if (!d) return
    delete d.el.dataset.dragging
    for (const el of d.list) { el.style.transform = ''; el.style.transition = ''; el.style.zIndex = ''; el.style.position = ''; el.style.boxShadow = ''; el.style.background = ''; el.style.pointerEvents = '' }
    d.over?.removeAttribute('data-drop-target')
  }
  /** долгое нажатие: ждём HOLD мс, палец за это время не должен уехать (иначе это прокрутка или свайп) */
  let cancelHold: (() => void) | null = null
  function hold(e: PointerEvent, el: HTMLElement) {
    const off = () => {
      clearTimeout(timer); cancelHold = null
      window.removeEventListener('pointermove', moved); window.removeEventListener('pointerup', off); window.removeEventListener('pointercancel', off)
    }
    const moved = (m: PointerEvent) => { if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > SLOP) off() }
    const timer = setTimeout(() => { off(); start(e, el, el); el.dataset.dragging = ''; navigator.vibrate?.(15) }, HOLD)
    window.addEventListener('pointermove', moved); window.addEventListener('pointerup', off); window.addEventListener('pointercancel', off)
    cancelHold = off
  }
  function down(e: PointerEvent) {
    swallow = false
    cancelHold?.()
    if (d || (e.pointerType === 'mouse' && e.button !== 0)) return
    const target = e.target as HTMLElement
    const handle = target.closest('[data-drag-handle]')
    const el = (handle ?? target.closest('[data-long-press]'))?.closest<HTMLElement>('[data-id]')
    if (!el || el.parentElement !== container) return
    if (!handle) { hold(e, el); return }
    e.preventDefault()
    start(e, el, handle)
  }
  function start(e: PointerEvent, el: HTMLElement, handle: Element) {
    const list = items()
    d = { el, list, rects: list.map(x => x.getBoundingClientRect()), from: list.indexOf(el), to: list.indexOf(el), startY: e.clientY, handle, pointerId: e.pointerId, over: null, arrow: null }
    try { handle.setPointerCapture(e.pointerId) } catch { /* ничего страшного: события придут и без захвата */ }
    for (const x of list) x.style.transition = x === el ? 'none' : 'transform 150ms'
    el.style.position = 'relative'; el.style.zIndex = '20'; el.style.background = 'rgb(var(--card))'; el.style.boxShadow = '0 6px 18px rgba(0,0,0,.15)'
    // строка едет за пальцем и иначе закрывала бы собой день, над которым её держат
    if (getDrop) el.style.pointerEvents = 'none'
    handle.addEventListener('pointermove', move as EventListener)
    handle.addEventListener('pointerup', up as EventListener)
    handle.addEventListener('pointercancel', cancel as EventListener)
  }
  function move(e: PointerEvent) {
    if (!d || e.pointerId !== d.pointerId) return
    const dy = e.clientY - d.startY
    if (getDrop) {
      const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      const day = under?.closest<HTMLElement>('[data-day]') ?? null
      // держим над стрелкой месяца — он листается, пока палец там
      const arrow = under?.closest<HTMLElement>('[data-drag-month]') ?? null
      if (arrow !== d.arrow) {
        window.clearInterval(d.arrowTimer)
        d.arrow = arrow
        if (arrow) d.arrowTimer = window.setInterval(() => arrow.click(), 600)
      }
      if (day !== d.over) { d.over?.removeAttribute('data-drop-target'); day?.setAttribute('data-drop-target', ''); d.over = day }
    }
    d.el.style.transform = `translateY(${dy}px)`
    const r = d.rects[d.from]
    const center = r.top + r.height / 2 + dy
    let to = 0
    d.rects.forEach((x, i) => { if (i !== d!.from && x.top + x.height / 2 < center) to++ })
    d.to = to
    d.list.forEach((el, i) => {
      if (i === d!.from) return
      el.style.transform = d!.from < to && i > d!.from && i <= to ? `translateY(${-r.height}px)` : d!.from > to && i < d!.from && i >= to ? `translateY(${r.height}px)` : ''
    })
  }
  function end() {
    if (!d) return null
    const { list, from, to, handle, el, over } = d
    handle.removeEventListener('pointermove', move as EventListener)
    handle.removeEventListener('pointerup', up as EventListener)
    handle.removeEventListener('pointercancel', cancel as EventListener)
    try { handle.releasePointerCapture(d.pointerId) } catch { /* уже отпущен */ }
    window.clearInterval(d.arrowTimer)
    clear()
    d = null
    return { list, from, to, id: el.dataset.id!, day: over?.dataset.day ?? null }
  }
  function up() {
    // отпустили после долгого нажатия — клик по строке не должен открыть карточку
    swallow = !!d && 'dragging' in d.el.dataset
    const r = end(); if (!r) return
    if (r.day) { getDrop?.()?.(r.id, r.day); return }
    if (r.from === r.to) return
    const ids = r.list.map(x => x.dataset.id!)
    ids.splice(r.to, 0, ids.splice(r.from, 1)[0])
    getCb()?.(ids)
  }
  function cancel() { end() }
  let swallow = false
  const click = (e: Event) => { if (swallow) { e.stopPropagation(); e.preventDefault(); swallow = false } }
  /** пока тащим — не прокручивать страницу; меню по долгому нажатию не открывать */
  const touchmove = (e: Event) => { if (d) e.preventDefault() }
  const menu = (e: Event) => { if ((e.target as HTMLElement).closest('[data-long-press]')) e.preventDefault() }
  container.addEventListener('pointerdown', down)
  container.addEventListener('click', click, true)
  container.addEventListener('touchmove', touchmove, { passive: false })
  container.addEventListener('contextmenu', menu)
  return () => {
    container.removeEventListener('pointerdown', down); container.removeEventListener('click', click, true)
    container.removeEventListener('touchmove', touchmove); container.removeEventListener('contextmenu', menu)
    cancelHold?.(); end()
  }
}

/** v-drag-sort="cb": перетаскивание за ручку; cb(ids) получает id в новом порядке (колбэк берётся свежий при каждом обновлении) */
export const vDragSort: Directive<HTMLElement & { _ds?: () => void; _cb?: (ids: string[]) => void }, (ids: string[]) => void> = {
  mounted(el, b) { el._cb = b.value; el._ds = dragSort(el, () => el._cb) },
  updated(el, b) { el._cb = b.value },
  unmounted(el) { el._ds?.() },
}
