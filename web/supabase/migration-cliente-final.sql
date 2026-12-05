-- Flujo del cliente final: respuesta ("estoy en casa / no puedo recibir"),
-- calificación post-entrega, y centro de avisos del admin.
alter table public.destinations add column if not exists customer_response text;
alter table public.destinations add column if not exists customer_response_at timestamptz;
alter table public.destinations add column if not exists rating smallint;
alter table public.destinations add column if not exists rating_comment text;
alter table public.destinations add column if not exists rated_at timestamptz;

create table if not exists public.notifications (
    id integer generated always as identity primary key,
    company_id uuid not null references public.companies(id) on delete cascade,
    type text not null,
    title text not null,
    body text,
    url text,
    read boolean not null default false,
    created_at timestamptz not null default now()
);
create index if not exists notifications_company_idx on public.notifications(company_id, read, created_at desc);
alter table public.notifications enable row level security;
