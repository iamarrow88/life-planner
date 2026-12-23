// Приложение для телефона (Capacitor): то, что отличает его от сайта/PWA.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { computed, watch } from 'vue'
import type { Router } from 'vue-router'
import type { useApp } from '../stores/app'
import { weekStart } from './time'
import { addListOpen, quickAddOpen } from './quickAdd'

/** true — запущено как приложение для телефона (Android), а не в браузере */
export const isNative = Capacitor.isNativePlatform()

/** Свой плагин (android/…/TimerNotificationPlugin.java): идущий таймер в шторке с секундомером и кнопкой «Стоп» */
interface TimerNotificationPlugin {
  show(o: { title: string; text: string; startedAt: number }): Promise<void>
  hide(): Promise<void>
  addListener(event: 'action', cb: (d: { action: string }) => void): Promise<PluginListenerHandle>
}
const TimerNotification = registerPlugin<TimerNotificationPlugin>('TimerNotification')

let resyncFn: (() => void) | null = null
/** Пересобрать расписание напоминаний сейчас (например, сразу после выдачи разрешения) */
export const resyncReminders = () => resyncFn?.()

export async function initNative(app: ReturnType<typeof useApp>, router: Router) {
  if (!isNative) return
  const [{ App }, { StatusBar, Style }, { LocalNotifications }, reminders] = await Promise.all([
    import('@capacitor/app'), import('@capacitor/status-bar'), import('@capacitor/local-notifications'), import('./nativeReminders'),
  ])

  // светлая полоса сверху, тёмные значки — как фон приложения
  // строка состояния — в тон теме телефона (Style.Dark — светлые значки на тёмном фоне)
  const dark = window.matchMedia('(prefers-color-scheme: dark)')
  const paintBar = () => {
    StatusBar.setStyle({ style: dark.matches ? Style.Dark : Style.Light }).catch(() => {})
    StatusBar.setBackgroundColor({ color: dark.matches ? '#14131B' : '#F6F5FA' }).catch(() => {})
  }
  paintBar(); dark.addEventListener('change', paintBar)

  // «Назад» на Android: сначала закрыть открытое окно, потом вернуться по истории, на главном экране — свернуть приложение
  App.addListener('backButton', ({ canGoBack }) => {
    if (quickAddOpen.value) { quickAddOpen.value = false; return }
    if (addListOpen.value) { addListOpen.value = false; return }
    if (app.postponeSheetId) return app.closePostponeSheet()
    if (app.editor) return app.closeEditor()
    if (app.detailId) return app.requestCloseTask()
    if (app.habitDetailId) return app.requestCloseHabit()
    if (app.searchQuery !== null) return app.closeSearch()
    if (canGoBack && router.currentRoute.value.path !== '/') return router.back()
    void App.minimizeApp()
  })

  // Было ли приложение свёрнуто до нажатия на кнопку в уведомлении: если да, после действия сворачиваем его обратно
  let inBackground = false, lastActive = Date.now()
  /** Пересобрать напоминания сразу (задаётся ниже, когда готова синхронизация) */
  let flushReminders: () => Promise<unknown> = async () => {}
  App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) { inBackground = false; lastActive = Date.now() } else {
      inBackground = true
      // уходим в фон: отложенная пересборка в свёрнутом приложении может не выполниться — делаем её сейчас,
      // иначе напоминание о только что выполненной задаче или привычке так и останется стоять
      void flushReminders()
    }
  })
  /** Дождаться конца запуска и фоновых загрузок: их устаревший ответ затёр бы только что сделанное */
  const whenIdle = () => new Promise<void>(resolve => {
    const stop = watch(() => app.ready && !app.loading && !app.syncing, idle => {
      if (!idle) return
      queueMicrotask(() => stop())
      resolve()
    }, { immediate: true })
  })
  /** Кнопка в напоминании о задаче: выполнить, на завтра или открыть окно переноса */
  async function onTaskAction(actionId: string, taskId: string, notificationId: number) {
    const fromBackground = inBackground || Date.now() - lastActive < 2500
    app.holdReloads = true
    try {
      await whenIdle()
      if (!app.user) return
      if (!app.data.tasks.some(t => t.id === taskId)) await app.load()
      if (!app.data.tasks.some(t => t.id === taskId)) await app.fetchTask(taskId)
      const task = app.data.tasks.find(t => t.id === taskId)
      if (!task) { app.showNotice('Задача не найдена: возможно, её уже удалили'); return }
      if (actionId === reminders.ACTION_POSTPONE) { void router.push('/today'); app.openPostponeSheet(taskId); return }
      if (actionId === reminders.ACTION_DONE) {
        if (task.status !== 'done') await app.updateTask(taskId, { status: 'done' })
        if (app.error) return
        app.showNotice(`«${task.title}» выполнена`)
      } else {
        if (!(await app.postponeTask(taskId, reminders.ACTION_TOMORROW))) return
        app.showNotice(`«${task.title}» перенесена на завтра`)
      }
      // уведомление уже не нужно. Убираем сразу и пересобираем расписание до того, как свернёмся:
      // в свёрнутом приложении отложенная пересборка может не успеть
      await LocalNotifications.removeDeliveredNotificationsById({ ids: [notificationId] }).catch(() => {})
      await resyncNow()
      // открылись только ради этого действия — возвращаем телефон туда, где он был
      if (fromBackground) void App.minimizeApp()
    } finally { app.holdReloads = false }
  }
  // нажали на уведомление: на кнопку — выполнить действие, на само уведомление — открыть нужный экран
  LocalNotifications.addListener('localNotificationActionPerformed', a => {
    const extra = a.notification.extra as { url?: string; taskId?: string } | undefined
    if (a.actionId !== 'tap' && extra?.taskId) { void onTaskAction(a.actionId, extra.taskId, a.notification.id); return }
    if (extra?.url) void router.push(extra.url)
  })

  // ---- Идущий таймер в шторке: показываем, пока он идёт; «Стоп» там останавливает его
  let shownTimer = ''
  const syncTimerNotification = () => {
    const r = app.running
    const key = r ? [r.id, r.started_at, app.runningTitle].join('|') : ''
    if (key === shownTimer) return
    shownTimer = key
    if (!r) { TimerNotification.hide().catch(() => {}); return }
    const since = new Date(r.started_at)
    const hm = String(since.getHours()).padStart(2, '0') + ':' + String(since.getMinutes()).padStart(2, '0')
    TimerNotification.show({ title: app.runningTitle || 'Таймер', text: 'Таймер идёт с ' + hm, startedAt: since.getTime() }).catch(() => {})
  }
  watch(() => [app.running?.id, app.running?.started_at, app.runningTitle], syncTimerNotification, { immediate: true })
  void TimerNotification.addListener('action', async d => {
    if (d.action !== 'stop') return
    const fromBackground = inBackground || Date.now() - lastActive < 2500
    app.holdReloads = true
    try {
      await whenIdle()
      if (!app.user) return
      if (app.running) {
        await app.stopTimer()
        if (app.error) return
        app.showNotice('Таймер остановлен')
      } else {
        // таймер уже остановили (например, на другом устройстве) — просто убираем уведомление
        shownTimer = ''; syncTimerNotification()
      }
      await resyncNow()
      if (fromBackground) void App.minimizeApp()
    } finally { app.holdReloads = false }
  })

  // напоминания пересобираются при любом изменении данных (с короткой паузой, чтобы серия изменений дала одну пересборку)
  let timer: ReturnType<typeof setTimeout> | undefined
  const sync = () => reminders.syncReminders({
    today: app.today, tasks: app.data.tasks, habits: app.data.habits, running: app.running, runningTitle: app.runningTitle,
    habitActiveOn: app.habitActiveOn, habitIsDone: app.habitIsDone, reviewDone: !!app.reviewFor(weekStart(app.today))?.completed_at,
    // при запуске данные могут быть ещё пустыми или из кэша: по ним уведомления из шторки не убираем, дождёмся загрузки
  }, !!app.user && app.ready && !app.loading && !app.syncing && !app.error).catch(e => { console.warn('reminders', e); return 0 })
  let dirty = false
  const resync = () => { dirty = true; clearTimeout(timer); timer = setTimeout(() => { dirty = false; void sync() }, 250) }
  const resyncNow = async () => { dirty = false; clearTimeout(timer); await sync() }
  // при сворачивании — только если есть несохранённая в расписании правка
  flushReminders = () => (dirty ? resyncNow() : Promise.resolve())
  resyncFn = resync
  // Следим не за всеми данными целиком (глубокий обход тормозит), а за короткой «подписью» только того, от чего зависят напоминания
  const reminderKey = computed(() => {
    const parts: string[] = [app.today, app.running ? `${app.running.id}@${app.running.started_at}` : '', app.reviewFor(weekStart(app.today))?.completed_at ?? '']
    for (const t of app.data.tasks) if (t.remind_before_minutes != null || t.status === 'done') parts.push(`${t.id}|${t.status}|${t.due_date}|${t.start_time}|${t.remind_before_minutes}|${t.title}`)
    for (const h of app.data.habits) if (h.remind_at) parts.push(`${h.id}|${h.remind_at}|${h.name}|${app.habitActiveOn(h, app.today) ? 1 : 0}|${app.habitIsDone(h) ? 1 : 0}`)
    return parts.join('\n')
  })
  watch(reminderKey, resync, { immediate: true })
  // вернулись в приложение: данные могли измениться на другом устройстве
  App.addListener('resume', () => { if (app.user && !app.holdReloads) void app.load().then(resync) })
}
