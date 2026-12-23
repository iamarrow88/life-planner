import type { Directive } from 'vue'

/**
 * v-swipe-close="fn" — нижняя панель закрывается свайпом сверху вниз.
 * Жест начинается, только если содержимое под пальцем прокручено к самому верху, иначе это обычная прокрутка.
 */
const THRESHOLD = 90
type Panel = HTMLElement & { __swipe?: { fn: () => void; off: () => void } }

export const vSwipeClose: Directive<Panel, () => void> = {
  mounted(el, { value }) {
    let x = 0, y = 0, dy = 0
    let state: 'idle' | 'wait' | 'drag' = 'idle'
    const reset = () => {
      state = 'idle'; dy = 0
      el.style.transition = 'transform 0.18s ease'
      el.style.transform = ''
    }
    const start = (e: TouchEvent) => {
      state = 'idle'
      if (e.touches.length !== 1) return
      for (let n = e.target as HTMLElement | null; n; n = n === el ? null : n.parentElement) if (n.scrollTop > 0) return
      x = e.touches[0].clientX; y = e.touches[0].clientY; dy = 0; state = 'wait'
    }
    const move = (e: TouchEvent) => {
      if (state === 'idle') return
      const dx = e.touches[0].clientX - x
      dy = e.touches[0].clientY - y
      if (state === 'wait') {
        if (dy < 0 || Math.abs(dx) > Math.abs(dy)) { if (Math.abs(dy) > 6 || Math.abs(dx) > 6) state = 'idle'; return }
        if (e.cancelable) e.preventDefault()
        if (dy < 8) return
        state = 'drag'
      }
      if (e.cancelable) e.preventDefault()
      el.style.transition = 'none'
      el.style.transform = `translateY(${Math.max(0, dy)}px)`
    }
    const end = () => {
      if (state !== 'drag') { state = 'idle'; return }
      const close = dy > THRESHOLD
      reset() // если окно останется (ошибка сохранения), оно вернётся на место
      if (close) el.__swipe?.fn()
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', reset)
    el.style.overscrollBehavior = 'contain'
    el.__swipe = {
      fn: value,
      off: () => {
        el.removeEventListener('touchstart', start)
        el.removeEventListener('touchmove', move)
        el.removeEventListener('touchend', end)
        el.removeEventListener('touchcancel', reset)
      },
    }
  },
  updated(el, { value }) { if (el.__swipe) el.__swipe.fn = value },
  unmounted(el) { el.__swipe?.off() },
}
