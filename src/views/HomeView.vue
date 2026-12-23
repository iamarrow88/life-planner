<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useApp } from '../stores/app'
import { addListOpen, quickAddOpen } from '../lib/quickAdd'
import NavList from '../components/NavList.vue'

/** Главный экран телефона: поиск, списки со счётчиками, сферы с проектами и кнопка «+». На компьютере то же самое стоит в боковом меню, поэтому там сразу открывается «Сегодня» */
const app = useApp()
const router = useRouter()
onMounted(() => { if (window.matchMedia('(min-width: 768px)').matches) void router.replace('/today') })
</script>

<template>
  <div class="pb-20 md:hidden">
    <div class="mb-3 flex items-center gap-2">
      <button type="button" class="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-line text-[16px] text-mute" data-test="home-search" @click="app.openSearch('')">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
        Найти что угодно
      </button>
      <RouterLink to="/more" class="grid h-11 w-11 place-items-center rounded-full text-mute" aria-label="Настройки" data-test="home-settings">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
      </RouterLink>
    </div>
    <NavList />
    <!-- Закреплённая нижняя панель: всегда под рукой, листать список до конца не нужно -->
    <div class="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl" data-test="home-bar">
      <div class="flex h-[4.5rem] items-center justify-between px-4">
        <button type="button" class="flex h-12 items-center gap-3 rounded-xl px-3 text-[16px] font-medium text-mute active:bg-accent-soft" data-test="add-list" @click="addListOpen = true">
          <span class="text-2xl leading-none">+</span>Добавить список
        </button>
        <button type="button" class="grid h-14 w-14 place-items-center rounded-full bg-brand text-3xl leading-none text-white shadow-[0_4px_14px_rgba(124,92,230,0.45)] transition active:scale-95" aria-label="Новая задача" data-test="fab" @click="quickAddOpen = true">+</button>
      </div>
    </div>
  </div>
</template>
