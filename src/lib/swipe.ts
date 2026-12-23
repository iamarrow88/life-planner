import { ref } from 'vue'

/** Свайп строки пальцем (мышью не работает): вертикальная прокрутка остаётся за браузером */
const START = 14
const FIRE = 80
const MAX = 120

export function useSwipe(o: { enabled: () => boolean; right: () => void; left: () => void }) {
  const dx = ref(0)
  let from: { x: number; y: number; id: number } | null = null
  let swiping = false
  let swallow = false
  const reset = () => { from = null; swiping = false; dx.value = 0 }
  const on = {
    pointerdown(e: PointerEvent) {
      swallow = false
      if (e.pointerType === 'mouse' || !o.enabled() || (e.target as HTMLElement).closest('[data-drag-handle]')) return
      from = { x: e.clientX, y: e.clientY, id: e.pointerId }
    },
    pointermove(e: PointerEvent) {
      if (!from || e.pointerId !== from.id) return
      const x = e.clientX - from.x, y = e.clientY - from.y
      if (!swiping) {
        if (Math.abs(y) > START) { from = null; return }
        if (Math.abs(x) < START || Math.abs(x) < Math.abs(y) * 1.5) return
        swiping = true
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* придут и без захвата */ }
      }
      dx.value = Math.max(-MAX, Math.min(MAX, x))
    },
    pointerup() {
      const d = dx.value
      swallow = swiping
      reset()
      if (d >= FIRE) o.right(); else if (d <= -FIRE) o.left()
    },
    pointercancel: reset,
  }
  /** после свайпа браузер может прислать click по строке — гасим его (вешать с .capture) */
  const click = (e: MouseEvent) => { if (swallow) { e.stopPropagation(); e.preventDefault(); swallow = false } }
  return { dx, on, click }
}
