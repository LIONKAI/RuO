-- RuO · esquema Postgres para Supabase (multi-empresa)
-- Ejecutar en: Supabase → SQL Editor → New query → pegar → Run
-- Para bases ya existentes NO uses este archivo: usa migration-multitenant.sql

-- Empresas clientes del SaaS. La api_key identifica a la empresa en la API
-- de integraciones (bot de WhatsApp / n8n).
create table if not exists public.companies (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    slug text not null unique,
    active boolean not null default true,
    api_key text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    plan text not null default 'piloto',
    max_vehicles integer not null default 5,
    monthly_price numeric(8, 2) not null default 300,
    notes text,
    notify_webhook_url text,
    -- Funciones opcionales por empresa ({} = todas habilitadas).
    features jsonb not null default '{}',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Perfiles ligados a auth.users.
-- role: 'superadmin' (dueño de la plataforma, company_id null)
--       'admin'      (dueño/despachador de una empresa)
--       'driver'     (chofer de una empresa)
create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    company_id uuid references public.companies (id) on delete cascade,
    name text not null,
    role text not null default 'driver' check (role in ('superadmin', 'admin', 'driver')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.vehicles (
    id bigint generated always as identity primary key,
    company_id uuid not null references public.companies (id) on delete cascade,
    driver_id uuid unique references public.profiles (id) on delete set null,
    name text not null,
    plate text not null unique,
    type text not null default 'camioneta',
    fuel_liters_per_km numeric(6, 3) not null default 0.10,
    capacity_units integer,
    depot_address text,
    depot_latitude double precision,
    depot_longitude double precision,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists vehicles_company_idx on public.vehicles (company_id);

create table if not exists public.workdays (
    id bigint generated always as identity primary key,
    company_id uuid not null references public.companies (id) on delete cascade,
    vehicle_id bigint not null references public.vehicles (id) on delete cascade,
    date date not null,
    status text not null default 'draft' check (status in ('draft', 'in_progress', 'completed')),
    route_version integer not null default 0,
    route_updated_at timestamptz,
    total_km numeric(8, 2),
    estimated_fuel_liters numeric(8, 2),
    last_latitude double precision,
    last_longitude double precision,
    last_position_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (vehicle_id, date)
);

create index if not exists workdays_company_date_idx on public.workdays (company_id, date);

-- Clientes frecuentes con recurrencia semanal (días de reparto).
-- weekdays: arreglo de enteros 0-6 (0 = domingo); vacío = sin recurrencia.
create table if not exists public.customers (
    id bigint generated always as identity primary key,
    company_id uuid not null references public.companies (id) on delete cascade,
    name text not null,
    phone text,
    address text not null,
    latitude double precision not null,
    longitude double precision not null,
    demand_units integer not null default 1,
    amount_to_collect numeric(10, 2),
    window_start text,
    window_end text,
    weekdays smallint[] not null default '{}',
    active boolean not null default true,
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists customers_company_idx on public.customers (company_id);

create table if not exists public.destinations (
    id bigint generated always as identity primary key,
    company_id uuid not null references public.companies (id) on delete cascade,
    workday_id bigint references public.workdays (id) on delete cascade, -- null = pool de pedidos
    address text not null,
    reference text not null,
    phone text,
    latitude double precision not null,
    longitude double precision not null,
    status text not null default 'pending' check (status in ('pending', 'completed', 'failed')),
    is_unplanned boolean not null default false,
    position integer,
    leg_distance_meters integer,
    leg_duration_seconds integer,
    leg_geometry jsonb,
    leg_steps jsonb,
    completed_at timestamptz,
    failure_reason text,
    failed_at timestamptz,
    service_date date not null default current_date,
    public_token uuid not null default gen_random_uuid() unique,
    demand_units integer not null default 1,
    window_start text,
    window_end text,
    amount_to_collect numeric(10, 2),
    collection_status text,
    payment_method text,
    customer_id bigint references public.customers (id) on delete set null,
    notes text,
    recipient_name text,
    pod_note text,
    pod_photo_path text,
    pod_signature_path text,
    delivered_latitude double precision,
    delivered_longitude double precision,
    customer_response text,
    customer_response_at timestamptz,
    rating smallint,
    rating_comment text,
    rated_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists destinations_workday_position_idx on public.destinations (workday_id, position);
create index if not exists destinations_service_date_idx on public.destinations (service_date, workday_id);
create index if not exists destinations_company_idx on public.destinations (company_id, service_date);
create index if not exists destinations_customer_idx on public.destinations (customer_id);

-- Suscripciones push (avisos al chofer/admin vía Web Push).
create table if not exists public.push_subscriptions (
    id bigint generated always as identity primary key,
    profile_id uuid not null references public.profiles (id) on delete cascade,
    endpoint text not null unique,
    p256dh text not null,
    auth text not null,
    created_at timestamptz not null default now()
);

-- Centro de avisos del admin (entregas, fallas, respuestas y calificaciones de clientes).
create table if not exists public.notifications (
    id integer generated always as identity primary key,
    company_id uuid not null references public.companies (id) on delete cascade,
    type text not null,
    title text not null,
    body text,
    url text,
    read boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists notifications_company_idx on public.notifications (company_id, read, created_at desc);
alter table public.notifications enable row level security;

-- Los perfiles los crea la aplicación (server actions con service role):
-- el registro de empresa y el alta de choferes pasan por /registro y
-- /admin/choferes, que controlan rol y empresa. No hay trigger automático
-- porque el rol y la empresa NUNCA deben venir de metadata del cliente.

-- Bucket para prueba de entrega (fotos y firmas; privado, se sirven con signed URLs)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pod', 'pod', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

-- ─────────────────────────────────────────────────────────────────────────────
-- Seguridad: Row Level Security
--
-- La anon key viaja al navegador, así que sin RLS cualquiera podría leer o
-- modificar estas tablas por la API REST de Supabase. El servidor de Next
-- accede con Drizzle usando el rol "postgres" (DATABASE_URL), que no está
-- sujeto a RLS, así que la app sigue funcionando igual. Por la API pública
-- solo queda permitido que cada usuario lea su propio perfil (lo usan el
-- login y el proxy para conocer el rol).
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.vehicles enable row level security;
alter table public.workdays enable row level security;
alter table public.destinations enable row level security;
alter table public.customers enable row level security;
alter table public.push_subscriptions enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
    for select to authenticated
    using ((select auth.uid()) = id);

drop policy if exists "companies_select_own" on public.companies;
create policy "companies_select_own" on public.companies
    for select to authenticated
    using (id = (select company_id from public.profiles where id = (select auth.uid())));


-- Sin políticas de escritura ni de lectura cruzada: todo lo demás pasa por el servidor.

-- ─────────────────────────────────────────────────────────────────────────────
-- Superadministrador de la plataforma: crea el usuario en
-- Authentication → Users → Add user y luego (cambia el correo):
--
--   insert into public.profiles (id, name, role, company_id)
--   values ((select id from auth.users where email = 'tu-correo@ruo.com'), 'Tu Nombre', 'superadmin', null)
--   on conflict (id) do update set role = 'superadmin', company_id = null;
--
-- Las empresas clientes NO se crean a mano: se registran solas en /registro.
-- ─────────────────────────────────────────────────────────────────────────────
