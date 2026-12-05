-- Tipo de vehículo para el avatar del panel: auto, camioneta, camion, moto, furgon.
alter table public.vehicles add column if not exists type text not null default 'camioneta';
