-- Funciones opcionales por empresa (personalización desde /admin/config).
-- jsonb con defaults en código: {} = todas las funciones habilitadas.
alter table public.companies add column if not exists features jsonb not null default '{}';
