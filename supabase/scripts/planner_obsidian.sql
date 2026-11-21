-- =====================================================================
-- KolaApp: ссылка на заметку Obsidian у задачи (дополнение к planner_schema.sql)
-- Выполнить один раз в Supabase → SQL Editor. Безопасно повторять.
-- Что делает:
--   * tasks.obsidian_link — ссылка obsidian://… на заметку, из которой задачу создал плагин KolaApp для Obsidian.
--     В карточке задачи появляется кнопка «Заметка в Obsidian». Без этой колонки плагин кладёт ссылку в описание задачи.
-- =====================================================================

begin;

alter table public.tasks add column if not exists obsidian_link text;
alter table public.tasks drop constraint if exists tasks_obsidian_link_check;
alter table public.tasks add constraint tasks_obsidian_link_check
  check (obsidian_link is null or (obsidian_link like 'obsidian://%' and length(obsidian_link) <= 2000));

commit;
