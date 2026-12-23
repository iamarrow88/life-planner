<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useApp } from '../stores/app'
import ProgressPie from './ProgressPie.vue'

/** Список разделов в стиле Things: главные списки со счётчиками, ниже сферы-области с проектами. Один и тот же на главном экране телефона и в боковом меню компьютера */
const app = useApp()
const route = useRoute()
const open = computed(() => app.data.tasks.filter(t => t.status === 'planned'))
const overdue = computed(() => open.value.filter(t => t.due_date && t.due_date < app.today).length)
const todayN = computed(() => open.value.filter(t => t.due_date === app.today).length)

type Glyph = 'inbox' | 'today' | 'upcoming' | 'anytime' | 'someday'
interface Row { to: string; label: string; glyph: Glyph; count?: number; badge?: number; gap?: boolean }
const rows = computed<Row[]>(() => [
  { to: '/inbox', label: 'Входящие', glyph: 'inbox', count: app.inbox.length },
  { to: '/today', label: 'Сегодня', glyph: 'today', count: todayN.value, badge: overdue.value, gap: true },
  { to: '/upcoming', label: 'Скоро', glyph: 'upcoming' },
  ...(app.anytimeReady ? [{ to: '/anytime', label: 'В любое время', glyph: 'anytime' as const }] : []),
  { to: '/someday', label: 'Когда-нибудь', glyph: 'someday', count: app.deferred.length },
])
/** «Журнал» нужен редко: спрятан под «Архив», по умолчанию свёрнут */
const archiveOpen = ref(false)
const isOn = (to: string) => route.path === to || route.path.startsWith(to + '/')
const rowCls = (on: boolean) => ['flex items-center gap-4 rounded-xl px-3 py-3 text-[17px] transition', on ? 'bg-accent-soft' : 'hover:bg-accent-soft/60']

/** Свёрнутые сферы запоминаются на устройстве */
const KEY = 'kola-nav-collapsed'
const collapsed = ref<string[]>((() => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } })())
function toggle(id: string) {
  collapsed.value = collapsed.value.includes(id) ? collapsed.value.filter(x => x !== id) : [...collapsed.value, id]
  try { localStorage.setItem(KEY, JSON.stringify(collapsed.value)) } catch { /* не страшно */ }
}
const progress = (projectId: string) => {
  const all = app.data.tasks.filter(t => t.project_id === projectId)
  return all.length ? all.filter(t => t.status === 'done').length / all.length : 0
}
const openIn = (projectId: string) => app.data.tasks.filter(t => t.project_id === projectId && t.status !== 'done').length

const extra = computed(() => [
  ...(app.modOn('diary') ? [{ to: '/diary', label: 'Дневник' }] : []),
  { to: '/misc', label: 'Списки' },
  { to: '/spheres', label: 'Баланс сфер' },
])
</script>

<template>
  <nav aria-label="Разделы">
    <ul>
      <li v-for="r in rows" :key="r.to" :class="r.gap && 'mt-3'">
        <RouterLink :to="r.to" :class="rowCls(isOn(r.to))" :data-test="'nav-' + r.to.slice(1)">
          <svg width="28" height="28" viewBox="0 0 24 24" class="shrink-0" aria-hidden="true">
            <template v-if="r.glyph === 'inbox'"><rect x="2.5" y="3.5" width="19" height="17" rx="3.5" fill="#2C9BE8" /><path d="M2.5 13h6l1.4 2.6h4.2L15.5 13h6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" /></template>
            <path v-else-if="r.glyph === 'today'" d="M12 2.4l2.9 6 6.5.9-4.8 4.5 1.2 6.5L12 17.1l-5.8 3.2 1.2-6.5-4.8-4.5 6.5-.9z" fill="#F6B90B" stroke="#F6B90B" stroke-width="1" stroke-linejoin="round" />
            <template v-else-if="r.glyph === 'upcoming'"><rect x="3" y="3.5" width="18" height="17.5" rx="3.5" fill="#E5365B" /><path d="M3 8.5h18" stroke="#fff" stroke-width="1.6" /><g fill="#fff"><circle cx="8" cy="12.5" r="1.1" /><circle cx="12" cy="12.5" r="1.1" /><circle cx="16" cy="12.5" r="1.1" /><circle cx="8" cy="16.5" r="1.1" /><circle cx="12" cy="16.5" r="1.1" /><circle cx="16" cy="16.5" r="1.1" /></g></template>
            <template v-else-if="r.glyph === 'someday'"><rect x="3" y="3" width="18" height="5.5" rx="1.8" fill="#A8934F" /><path d="M4.5 8.5h15v10.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z" fill="#A8934F" /><path d="M10 12.5h4" stroke="#fff" stroke-width="1.8" stroke-linecap="round" /></template>
            <template v-else-if="r.glyph === 'anytime'"><path d="M12 2.5l9.5 5-9.5 5-9.5-5z" fill="#2BB3A3" /><path d="M2.5 12l9.5 5 9.5-5M2.5 16.5l9.5 5 9.5-5" fill="none" stroke="#2BB3A3" stroke-width="2" stroke-linejoin="round" /></template>
          </svg>
          <span class="flex-1 font-semibold">{{ r.label }}</span>
          <span v-if="r.badge" class="grid h-6 min-w-6 place-items-center rounded-full bg-[#EE3B63] px-1.5 text-xs font-bold text-white" title="Просрочено">{{ r.badge }}</span>
          <span v-if="r.count" class="min-w-4 text-right text-base text-mute">{{ r.count }}</span>
        </RouterLink>
      </li>
    </ul>

    <button type="button" class="mt-2 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-mute" :aria-expanded="archiveOpen" data-test="archive-toggle" @click="archiveOpen = !archiveOpen">
      <span class="flex-1 text-left">Архив</span><span>{{ archiveOpen ? '▴' : '▾' }}</span>
    </button>
    <RouterLink v-if="archiveOpen" to="/logbook" :class="rowCls(isOn('/logbook'))" data-test="nav-logbook">
      <svg width="28" height="28" viewBox="0 0 24 24" class="shrink-0" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3.5" fill="none" stroke="#2E9E5B" stroke-width="1.8" /><path d="M7.5 12.5l3 3 6-7" fill="none" stroke="#2E9E5B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
      <span class="flex-1 font-semibold">Журнал</span>
    </RouterLink>

    <div class="my-4 border-t border-line"></div>

    <section v-for="s in app.data.spheres" :key="s.id" class="mb-1">
      <div class="flex items-center rounded-xl pr-1 hover:bg-accent-soft/60" :class="isOn('/spheres/' + s.id) && !app.projectsOf(s.id).length && 'bg-accent-soft'">
        <RouterLink :to="'/spheres/' + s.id" class="flex min-w-0 flex-1 items-center gap-4 px-3 py-3 text-[17px] font-semibold">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" :stroke="s.color" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="shrink-0" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9" /></svg>
          <span class="truncate">{{ s.name }}</span>
        </RouterLink>
        <button v-if="app.projectsOf(s.id).length" type="button" class="grid h-10 w-10 place-items-center rounded-full text-mute" :aria-expanded="!collapsed.includes(s.id)" :aria-label="(collapsed.includes(s.id) ? 'Развернуть ' : 'Свернуть ') + s.name" @click="toggle(s.id)">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" :class="!collapsed.includes(s.id) && 'rotate-180'" class="transition"><path d="M6 9l6 6 6-6" /></svg>
        </button>
      </div>
      <ul v-if="!collapsed.includes(s.id)">
        <li v-for="p in app.projectsOf(s.id)" :key="p.id">
          <RouterLink :to="'/projects/' + p.id" :class="rowCls(isOn('/projects/' + p.id))">
            <ProgressPie :value="progress(p.id)" :size="22" class="ml-0.5" />
            <span class="flex-1 truncate">{{ p.name }}</span>
            <span v-if="openIn(p.id)" class="text-base text-mute">{{ openIn(p.id) }}</span>
          </RouterLink>
        </li>
      </ul>
    </section>

    <div class="my-4 border-t border-line"></div>
    <ul>
      <li v-for="e in extra" :key="e.to">
        <RouterLink :to="e.to" :class="rowCls(isOn(e.to))" class="!py-2.5 text-[16px] text-mute"><span class="flex-1">{{ e.label }}</span><span>›</span></RouterLink>
      </li>
    </ul>
  </nav>
</template>
