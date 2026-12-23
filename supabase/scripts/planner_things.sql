-- =====================================================================
-- KolaApp: поля для интерфейса в стиле Things (дополнение к planner_schema.sql)
-- Выполнить один раз в Supabase → SQL Editor. Безопасно повторять.
-- Что делает (только добавляет колонки, существующие данные не меняет):
--   * tasks.deadline — крайний срок (отдельно от даты выполнения);
--   * tasks.evening  — «Вечером» в дне выполнения;
--   * tasks.anytime  — список «В любое время» (для следующего этапа);
--   * projects.note  — заметки проекта (для следующего этапа).
-- =====================================================================

alter table public.tasks add column if not exists deadline date;
alter table public.tasks add column if not exists evening boolean not null default false;
alter table public.tasks add column if not exists anytime boolean not null default false;
alter table public.projects add column if not exists note text;
