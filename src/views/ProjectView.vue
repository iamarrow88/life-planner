<script setup lang="ts">
import { useAddContext } from '../lib/quickAdd'
import { computed, onMounted, ref, watch } from 'vue'
import { useApp } from '../stores/app'
import AutoTextarea from '../components/AutoTextarea.vue'
import ProgressPie from '../components/ProgressPie.vue'
import TaskRow from '../components/TaskRow.vue'
import Icon from '../components/Icon.vue'
import { projectTasks } from '../lib/projectTasks'
import { describe } from '../lib/recurrence'
import { vDragSort } from '../lib/dragSort'

/** Проект: круг прогресса, заметки, открытые задачи и выполненные по кнопке */
const props = defineProps<{ id: string }>()
const app = useApp()
const project = computed(() => app.projectById(props.id))
const sphere = computed(() => app.sphereById(project.value?.sphere_id ?? null))
const list = computed(() => projectTasks(app.data.tasks, props.id))
const open = computed(() => [...list.value.open].sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9)))
const done = computed(() => [...list.value.done].sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? '')))
/** Повторы, у которых сейчас нет созданной задачи (следующая дальше месяца): показываем строкой с расписанием */
const waiting = computed(() => app.data.recurrences.filter(r => r.project_id === props.id && (!r.ends_on || r.ends_on >= app.today)
  && !list.value.repeating.some(t => t.recurrence_id === r.id)))
const showDone = ref(false)
const note = ref('')
watch(() => project.value?.id, () => { note.value = project.value?.note ?? ''; showDone.value = false }, { immediate: true })
function saveNote() {
  const next = note.value.trim() || null
  if (project.value && next !== (project.value.note ?? null)) void app.setProjectNote(props.id, next)
}
// прогресс считается по всем задачам проекта, включая давно выполненные
onMounted(() => { if (!app.allTasksLoaded) void app.loadAllTasks() })
// что подставить в новую задачу по кнопке «+»
useAddContext(() => ({ anytime: true, project_id: props.id, sphere_id: project.value?.sphere_id ?? null }))
</script>

<template>
  <p v-if="!project" class="card p-6 text-center text-sm text-mute">Проект не найден.</p>
  <template v-else>
    <header class="mb-4">
      <div class="flex items-center gap-3">
        <ProgressPie :value="list.progress" :size="28" />
        <h1 class="min-w-0 flex-1 text-2xl font-bold leading-tight [overflow-wrap:anywhere]">{{ project.name }}</h1>
      </div>
      <RouterLink v-if="sphere" :to="'/spheres/' + sphere.id" class="mt-1 inline-flex items-center gap-2 text-sm text-mute" title="Переименовать или убрать в архив можно на странице сферы">
        <span class="h-2.5 w-2.5 rounded" :style="{ background: sphere.color }"></span>{{ sphere.name }} ›
      </RouterLink>
      <AutoTextarea v-if="app.anytimeReady" v-model="note" class="mt-2 !border-0 !bg-transparent !px-0 !ring-0" :min-rows="1" placeholder="Заметки проекта" data-test="project-note" @focusout="saveNote" />
    </header>
    <div v-if="open.length" v-drag-sort="(ids: string[]) => app.reorderTasks(ids)" class="card divide-y divide-line">
      <TaskRow v-for="t in open" :key="t.id" :data-id="t.id" :task="t" sortable />
    </div>
    <p v-else-if="!list.repeating.length && !waiting.length" class="card p-6 text-center text-sm text-mute">Открытых задач нет.</p>
    <button v-if="done.length" type="button" class="mt-4 text-sm font-semibold text-accent" data-test="project-done" @click="showDone = !showDone">
      {{ showDone ? 'Скрыть выполненные' : 'Показать выполненные' }} ({{ done.length }})
    </button>
    <div v-if="showDone" class="card mt-2 divide-y divide-line">
      <TaskRow v-for="t in done" :key="t.id" :task="t" />
    </div>
    <section v-if="list.repeating.length || waiting.length" class="mt-6" data-test="project-repeating">
      <h2 class="mb-2 text-sm font-semibold text-mute">Повторяющиеся</h2>
      <div class="card divide-y divide-line">
        <TaskRow v-for="t in list.repeating" :key="t.id" :task="t" />
        <div v-for="r in waiting" :key="r.id" class="flex items-center gap-3.5 px-4 py-3 text-mute">
          <Icon name="repeat" :size="18" class="shrink-0" />
          <span class="min-w-0 flex-1">
            <span class="block [overflow-wrap:anywhere]">{{ r.title }}</span>
            <span class="block text-xs">{{ describe(r) }}</span>
          </span>
        </div>
      </div>
    </section>
  </template>
</template>
