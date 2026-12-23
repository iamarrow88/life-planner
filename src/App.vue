<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { useApp } from './stores/app'
import NavList from './components/NavList.vue'
import QuickAddSheet from './components/QuickAddSheet.vue'
import AddListSheet from './components/AddListSheet.vue'
import { addListOpen, quickAddOpen } from './lib/quickAdd'
import TimerBar from './components/TimerBar.vue'
import TimeEditor from './components/TimeEditor.vue'
import LongTimerFix from './components/LongTimerFix.vue'
import TaskDetail from './components/TaskDetail.vue'
import HabitDetail from './components/HabitDetail.vue'
import TaskSearch from './components/TaskSearch.vue'
import PullToRefresh from './components/PullToRefresh.vue'
import PostponeSheet from './components/PostponeSheet.vue'
import { repo, supabaseProblems } from './data'
import { initNative, isNative } from './lib/native'
import { initWebNotificationCleanup } from './lib/webNotifications'
import { weekStart } from './lib/time'

/** Логотип из public/ (учитывает папку сайта, например /life-planner/) */
const logo = import.meta.env.BASE_URL + 'icon.svg'

const app = useApp()
const route = useRoute()
const router = useRouter()
/** Ссылка вида …/today?task=<id> (например, из Obsidian) открывает карточку задачи; параметр из адреса убираем */
watch([() => route.query.task, () => app.ready, () => app.user], ([id]) => {
  if (typeof id !== 'string' || !id || !app.ready || !app.user) return
  app.openTask(id)
  const { task: _drop, ...rest } = route.query
  void router.replace({ query: rest })
}, { immediate: true })
// приложение для телефона: системные напоминания, кнопка «Назад», статус-бар
void initNative(app, router)
// сайт: убирать из шторки push-уведомления о том, что уже сделано
if (!isNative) initWebNotificationCleanup(app, () => !!app.reviewFor(weekStart(app.today))?.completed_at)
const showShell = computed(() => !!app.user && route.path !== '/login')
/** Прокручиваемая часть экрана: на ней работает «потяни вниз — обновится» */
const mainEl = ref<HTMLElement | null>(null)
/** «Назад» в шапке на телефоне: на предыдущий экран, а если его нет (открыли по ссылке) — на главный список */
const goBack = () => (window.history.state?.back ? router.back() : void router.push('/'))
async function logout() { await app.signOut(); router.push('/login') }
const hasFab = computed(() => ['/today', '/inbox', '/upcoming', '/anytime', '/someday'].includes(route.path) || route.path.startsWith('/projects/'))
</script>

<template>
  <div v-if="!app.ready" class="grid h-full place-items-center text-mute">Загрузка…</div>
  <RouterView v-else-if="!showShell" />
  <div v-else class="flex h-full flex-col md:flex-row">
    <!-- Боковое меню на ПК -->
    <aside class="glass m-3 mr-0 hidden w-72 shrink-0 flex-col rounded-[1.75rem] p-3 md:flex">
      <div class="mb-4 flex items-center gap-2 px-2 text-lg font-bold text-accent-deep">
        <img :src="logo" alt="" class="h-8 w-8" /> KolaApp
      </div>
      <button class="btn-primary mb-3 w-full" data-test="side-add" @click="quickAddOpen = true">+ Новая задача</button>
      <button type="button" class="mb-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-line text-sm text-mute" @click="app.openSearch('')">Найти что угодно</button>
      <div class="-mx-1 min-h-0 flex-1 overflow-y-auto px-1"><NavList /></div>
      <button type="button" class="flex shrink-0 items-center gap-3 border-t border-line px-3 py-2.5 text-[15px] font-medium text-mute hover:text-accent" data-test="side-add-list" @click="addListOpen = true">
        <span class="w-[22px] text-center text-xl leading-none">+</span>Добавить список
      </button>
      <RouterLink to="/more" class="mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium text-mute hover:bg-accent-soft" active-class="!bg-accent-soft !text-accent" data-test="side-settings">
        <NavIcon name="more" /> Настройки
      </RouterLink>
      <div class="mt-3 px-2 text-xs text-mute">
        <div v-if="repo.mode === 'demo'" class="mb-2 rounded-lg bg-amber-50 p-2 text-amber-800">Демо-режим: данные хранятся только в этом браузере<template v-if="supabaseProblems.length">. Supabase не подключён: {{ supabaseProblems.join('; ') }}</template></div>
        <div class="truncate">{{ app.user?.email }}</div>
        <button v-if="repo.mode !== 'demo'" class="mt-1 font-semibold text-accent" @click="logout">Выйти</button>
      </div>
    </aside>

    <main ref="mainEl" class="relative min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
      <PullToRefresh :target="mainEl" />
      <div v-if="route.path !== '/'" class="sticky top-0 z-10 flex h-12 items-center bg-bg/90 px-2 backdrop-blur md:hidden">
        <button type="button" class="flex items-center gap-1 rounded-xl px-2 py-1.5 text-[17px] font-medium text-accent" data-test="back" @click="goBack">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7" /></svg>Назад
        </button>
      </div>
      <TimerBar />
      <div v-if="repo.mode === 'demo'" class="bg-amber-50 px-4 py-2 text-xs text-amber-900">
        <b>Демо-режим:</b> данные хранятся только в этом браузере, входа и регистрации нет.
        <template v-if="supabaseProblems.length"><br />Supabase не подключён: <b>{{ supabaseProblems.join('; ') }}</b>. Проверь файл <code>.env</code> (рядом с package.json) и перезапусти <code>npm run dev</code>.</template>
        <template v-else> Подключи Supabase — см. README.</template>
      </div>
      <div class="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 md:px-8 md:pb-10 md:pt-8" :class="route.path === '/' && '!pt-3'">
        <div v-if="app.error" class="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{{ app.error }}</div>
        <RouterView />
      </div>
    </main>

    <!-- «+» на списках задач (на главном экране он в нижней панели, на компьютере — в боковом меню) -->
    <button v-if="hasFab" type="button" class="fixed bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] right-5 z-20 grid h-14 w-14 place-items-center rounded-full bg-brand text-3xl leading-none text-white shadow-[0_6px_20px_rgba(124,92,230,0.45)] transition active:scale-95 md:hidden" aria-label="Новая задача" data-test="list-fab" @click="quickAddOpen = true">+</button>
    <PostponeSheet />
    <p v-if="app.notice" role="status" class="fixed inset-x-4 bottom-20 z-40 mx-auto max-w-sm rounded-xl bg-ink px-4 py-2.5 text-center text-sm text-bg shadow-lg md:bottom-6" data-test="notice">{{ app.notice }}</p>
    <TaskSearch />
    <TaskDetail />
    <HabitDetail />
    <TimeEditor />
    <LongTimerFix />

    <QuickAddSheet />
    <AddListSheet />
  </div>
</template>
