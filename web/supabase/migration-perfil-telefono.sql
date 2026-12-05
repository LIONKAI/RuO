-- Teléfono en perfiles: permite llamar al chofer desde el panel de flota.
alter table profiles add column if not exists phone text;
