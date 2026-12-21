<script setup lang="ts">
import { computed } from 'vue'
import { useApp } from '../stores/app'
import NavIcon from '../components/NavIcon.vue'

/** «Ещё»: разделы, которым не хватило места внизу экрана на телефоне */
const app = useApp()
const items = computed(() => [
  { to: '/logbook', icon: 'logbook', title: 'Журнал', note: 'Всё, что уже сделано' },
  { to: '/spheres', icon: 'spheres', title: 'Сферы', note: 'Области жизни, цели и время' },
  ...(app.modOn('diary') ? [{ to: '/diary', icon: 'diary' as const, title: 'Дневник', note: 'Записи, настроение, итоги недель' }] : []),
  { to: '/misc', icon: 'misc', title: 'Списки', note: 'Книги, фильмы, покупки, желания' },
  { to: '/more', icon: 'more', title: 'Настройки', note: 'Уведомления, модули, резервная копия' },
] as const)
</script>

<template>
  <h1 class="mb-5 text-2xl font-bold">Ещё</h1>
  <div class="space-y-3">
    <RouterLink v-for="i in items" :key="i.to" :to="i.to" class="card flex items-center gap-3 px-4 py-3.5 hover:border-accent" :data-test="'menu-' + i.to.slice(1)">
      <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><NavIcon :name="i.icon" /></span>
      <span class="min-w-0 flex-1"><span class="block font-semibold">{{ i.title }}</span><span class="block text-xs text-mute">{{ i.note }}</span></span>
      <span class="text-mute">›</span>
    </RouterLink>
  </div>
</template>
