import { onBeforeUnmount, ref } from 'vue'

/** Открыто ли окно новой задачи (кнопка «+» и боковое меню) */
export const quickAddOpen = ref(false)

/** Открыто ли окно «Добавить список» */
export const addListOpen = ref(false)

/** Что подставить в новую задачу: зависит от экрана, на котором нажали «+» */
export interface AddContext {
  date?: string; anytime?: boolean; someday?: boolean
  sphere_id?: string | null; project_id?: string | null; tags?: string[]
}
let provider: (() => AddContext) | null = null
export const addContext = (): AddContext => provider?.() ?? {}
export function useAddContext(fn: () => AddContext) {
  provider = fn
  onBeforeUnmount(() => { if (provider === fn) provider = null })
}

/** «Назад» на Android: окно новой задачи сначала закрывает свою открытую панель */
let back: (() => void) | null = null
export const setQuickAddBack = (fn: () => void) => { back = fn }
export const quickAddBack = () => { if (back) back(); else quickAddOpen.value = false }
