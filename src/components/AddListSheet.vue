<script setup lang="ts">
import { vSwipeClose } from '../lib/swipeClose'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useApp } from '../stores/app'
import { addListOpen } from '../lib/quickAdd'

/** Окно «Добавить список»: сначала выбор из двух пунктов (проект или сфера), потом название */
const app = useApp()
const router = useRouter()
const kind = ref<'choose' | 'project' | 'sphere'>('choose')
const input = ref<HTMLInputElement | null>(null)
const CHOICES = [
  { id: 'project', title: 'Новый проект', hint: 'Цель с шагами и заметками' },
  { id: 'sphere', title: 'Новая сфера', hint: 'Часть жизни: работа, семья, здоровье' },
] as const
const name = ref('')
const sphereId = ref('')
const color = ref('')
const busy = ref(false)
watch(addListOpen, o => {
  if (!o) return
  name.value = ''; sphereId.value = ''
  kind.value = 'choose'
  color.value = app.sphereColors.find(c => !app.data.spheres.some(s => s.color === c)) ?? app.sphereColors[0]
})
const ready = computed(() => kind.value !== 'choose' && !!name.value.trim() && (kind.value === 'sphere' || !!sphereId.value) && !busy.value)
const close = () => { addListOpen.value = false }

/** Свайп вниз и подложка: заполненный список создаётся; не хватает сферы — спрашиваем */
function dismiss() {
  if (busy.value) return
  if (kind.value === 'choose' || !name.value.trim()) return close()
  if (ready.value) { void add(); return }
  if (window.confirm('Проект не создать: не выбрана сфера. Закрыть без сохранения?')) close()
}

async function choose(k: 'project' | 'sphere') {
  kind.value = k
  await nextTick()
  input.value?.focus()
}

async function add() {
  if (!ready.value) return
  const title = name.value.trim()
  busy.value = true
  try {
    let to = ''
    if (kind.value === 'project') {
      const p = await app.addProject(sphereId.value, title)
      if (p) to = '/projects/' + p.id
    } else if (await app.addSphere(title, color.value, 0)) {
      const s = app.data.spheres.find(x => x.name === title)
      if (s) to = '/spheres/' + s.id
    }
    // не получилось — окно остаётся открытым, введённое название не пропадает
    if (!to) { app.showNotice(app.error || 'Не получилось создать список'); return }
    close()
    await router.push(to)
  } finally { busy.value = false }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="addListOpen" class="fixed inset-0 z-50 flex items-end justify-center md:items-center" role="dialog" aria-label="Новый список" @keydown.esc="close">
      <div class="backdrop absolute inset-0" @click="dismiss"></div>
      <form v-swipe-close="dismiss" class="glass-pop safe-bottom relative w-full max-w-md !rounded-b-none md:!rounded-b-2xl" data-test="add-list-sheet" @submit.prevent="add">
        <div class="max-h-[80vh] overflow-y-auto p-4">
          <ul v-if="kind === 'choose'">
            <li v-for="c in CHOICES" :key="c.id">
              <button type="button" class="flex w-full items-center gap-4 rounded-xl px-2 py-3 text-left active:bg-accent-soft disabled:opacity-40" :disabled="c.id === 'project' && !app.data.spheres.length" :data-test="'add-list-' + c.id" @click="choose(c.id)">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="shrink-0 text-accent" aria-hidden="true">
                  <circle v-if="c.id === 'project'" cx="12" cy="12" r="8.5" />
                  <template v-else><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9" /></template>
                </svg>
                <span><span class="block text-[17px] font-semibold">{{ c.title }}</span><span class="block text-sm text-mute">{{ c.hint }}</span></span>
              </button>
            </li>
          </ul>
          <template v-else>
          <div class="mb-3 flex items-center gap-2">
            <button type="button" class="grid h-9 w-9 place-items-center rounded-full text-2xl leading-none text-mute" aria-label="К выбору списка" data-test="add-list-back" @click="kind = 'choose'; name = ''">‹</button>
            <span class="text-[17px] font-semibold">{{ kind === 'project' ? 'Новый проект' : 'Новая сфера' }}</span>
          </div>
          <input ref="input" v-model="name" class="input" maxlength="80" placeholder="Название" aria-label="Название" />
          <template v-if="kind === 'project'">
            <div class="mb-2 mt-3 text-xs text-mute">В какой сфере</div>
            <div class="flex flex-wrap gap-2">
              <button v-for="s in app.data.spheres" :key="s.id" type="button" class="chip py-1.5" :class="sphereId === s.id && 'chip-on'" :aria-pressed="sphereId === s.id" @click="sphereId = s.id">
                <span class="h-2.5 w-2.5 rounded-full" :style="{ background: s.color }"></span>{{ s.name }}
              </button>
            </div>
          </template>
          <template v-else>
            <div class="mb-2 mt-3 text-xs text-mute">Цвет</div>
            <div class="flex flex-wrap gap-2.5">
              <button v-for="c in app.sphereColors" :key="c" type="button" class="h-8 w-8 rounded-full" :class="color === c && 'ring-2 ring-accent ring-offset-2 ring-offset-card'" :style="{ background: c }" :aria-label="'Цвет ' + c" :aria-pressed="color === c" @click="color = c"></button>
            </div>
          </template>
          <button class="btn-primary mt-4 w-full" :disabled="!ready">Создать</button>
          </template>
        </div>
      </form>
    </div>
  </Teleport>
</template>
