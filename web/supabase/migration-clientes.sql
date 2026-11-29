-- Clientes frecuentes con recurrencia semanal (días de reparto) + vínculo en pedidos.
-- weekdays: arreglo de enteros 0-6 (0 = domingo, como extract(dow from ...)); vacío = sin recurrencia.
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

alter table public.destinations add column if not exists customer_id bigint references public.customers (id) on delete set null;
create index if not exists destinations_customer_idx on public.destinations (customer_id);

-- Notas de entrega para el chofer ("bidón retornable", "tocar fuerte"): se copian
-- del cliente al generar el pedido y se pueden editar a mano por pedido.
alter table public.destinations add column if not exists notes text;

-- Acceso solo desde el servidor (Drizzle), igual que el resto de tablas operativas.
alter table public.customers enable row level security;
