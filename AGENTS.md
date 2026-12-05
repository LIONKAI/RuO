# RuO — Guía del proyecto para agentes

> **Aviso**: este repo NO es una aplicación Laravel. Versiones anteriores de este archivo
> y de `CLAUDE.md` contenían boilerplate de Laravel Boost (instalar PHP/Composer, artisan,
> etc.) — **ignorarlo por completo, no aplica**. La app es Next.js + Supabase.

## Qué es RuO

SaaS multiempresa de última milla (entregas con flota propia) operando en Bolivia.
Repo `LIONKAI/RuO`; la app vive en `web/`. Producción: **ruo-lac.vercel.app**.

## Stack

- **Next.js 16.4.6** (Turbopack, Cache Components, serverActions experimental) + React 19 + TypeScript
- **Tailwind CSS v4** (tema en `web/src/app/globals.css` vía `@theme`)
- **Drizzle ORM** sobre **Supabase Postgres**; auth con Supabase Auth
- **Vitest** para tests de lógica pura
- Deploy: push a `main` en GitHub → Vercel auto-deploy (proyecto `rolando-raul-gutierrez-revollo-s-projects/ruo`)
- **PWA** instalable con push notifications (VAPID)

## Verificación estándar (correr desde `web/`)

```sh
npx tsc --noEmit && npm run lint && npm test && npm run build
```

Estado base esperado: **64/64 tests**, lint limpio salvo 3 warnings preexistentes conocidos
(dos `<img>` en `admin/entregas/[id]` y `lejos` sin uso en tests). Windows: usar bash de Git.

## Procesos y trampas conocidas (importante)

1. **Migraciones de BD**: el MCP de Supabase es read-only. Para aplicar una migración:
   crear `web/apply-migration-tmp.mjs` (postgres.js con `DATABASE_URL` de `web/.env.local`,
   leer el SQL, `sql.unsafe()`, end), ejecutarlo y **borrarlo**. Mantener sincronizados los
   tres: `web/supabase/migration-<nombre>.sql`, `web/supabase/schema.sql` (instalación fresca)
   y `web/src/db/schema.ts` (Drizzle).
2. **Vercel Hobby**: los crons solo admiten frecuencia diaria. Una entrada tipo `*/15 * * * *`
   en `vercel.json` **invalida el deploy entero** (el build ni arranca, duración 0ms).
3. **Pureza React**: `Date.now()` y similares no pueden llamarse en render de server
   components (error de lint `impure function`). Mover la lógica a helpers en `src/lib/`
   (ver `fleetStateOf`/`aggregateRhythm` en `lib/domain.ts`).
4. **Turbopack stale**: si el dev server sirve chunks viejos tras ediciones grandes,
   matar el proceso, borrar `web/.next` y reiniciar.
5. **Comentarios de bloque**: nunca escribir secuencias `*`/` dentro de `/* */`
   (un schedule de cron en un comentario rompió el parseo de todo el build una vez).
6. `rg` no está instalado en el shell; usar grep o Python. Logs de build fallidos:
   `npx vercel inspect <url-del-deploy> --logs`.
7. `import 'server-only'` en `lib/queries.ts` y otros: la lógica que se testea con vitest
   debe vivir en `lib/domain.ts` u otro módulo sin esa directiva.

## Sistema de diseño (el usuario lo cuida MUCHO, especialmente en iPhone/PWA)

- `.corners` es la clase central de tarjetas (definida fuera de la capa de utilities para
  ganar a `bg-white`). No dispersar estilos de tarjeta ad-hoc.
- **Trampa de iPhone/Safari**: elementos con `backdrop-filter` (vidrio) NO deben retener
  `transform` permanente — la animación de entrada usa `fill-mode: backwards`, nunca `both`.
- Tarjetas intencionalmente oscuras: usar `glass-onyx` o `corners-dark` (si no, el override
  global de vidrio las vuelve blanco lechoso).
- Páginas públicas (landing, login, seguimiento) llevan fondo transparente para que se vea
  la aurora; no taparla con fondos sólidos.
- Dark mode: clase `.dark` en `<html>` con overrides globales en `globals.css` (no llenar
  componentes de `dark:`). El toggle vive en Config → Apariencia (`ThemeSetting`, CSS puro).
- **Sin emojis pictográficos en la UI** (decisión del usuario). Glifos tipográficos ok (✓ ★ ●).
  Ayuda contextual con el componente `Tip` (tooltip emergente CSS puro) — instrucciones
  visibles solo lo esencial (activar push, webhook de WhatsApp, hints cortos de campos).
- Bolivia es UTC-4 fijo sin DST: `horaBolivia()` en `lib/domain.ts`. `todayIso()` igual.
- **La importación de Excel se eliminó intencionalmente** (geocoding inviable) — no reintroducir
  sin pedido expreso del usuario.

## Mapa de la app

- `/admin` — **Centro de operaciones**: tarjetas cuadradas de flota con glow de estado
  (verde/activo, rojo/detenido, gris/inactivo — `fleetStateOf`), tap largo o `⋯` abre hoja
  de acciones (llamar chofer, reasignar todas las pendientes — `reassignAllPending`),
  comparador de jornada (`JornadaChart` + `deliveryRhythm`), modo monitoreo `?monitor=1`
  (`AutoRefresh` + `MonitorClock`). Detalle por vehículo en `/admin/flota/[id]`.
- `/admin/vehiculos` — **Logística** con tabs Vehículos/Choferes. `vehicles.type`
  (auto/camioneta/camion/moto/furgon) con avatares SVG (`VehicleAvatar`), `profiles.phone`.
- `/admin/pedidos` — pool del día; reparto inteligente `pickMinimalFleet` (mínimo de
  vehículos según capacidad) en `lib/services/fleet.ts`.
- `/admin/resumen` — tabs por día/reportes: cierre de caja por método de pago, puntualidad
  (completedAt vs windowEnd), motivos de falla.
- `/admin/config` — perfil/empresa/correo, apariencia, exportar clientes CSV, webhook
  WhatsApp, toggles de features, sesión/salir. Features por empresa en `lib/features.ts`.
- `/chofer` — jornada del chofer con GPS (`GpsReporter` con manejo de permisos),
  POD foto/firma/motivos de falla.
- `/seguimiento/[token]` — cliente final: polling 12s (`CustomerLive`), posición en vivo,
  responder en_casa/no_puede, calificación 1-5 estrellas. API en `/api/seguimiento/[token]`.
- **Avisos**: tabla `notifications` + `NotifyBell` (polling 30s). Detector de atascos en
  caliente dentro de `GET /api/avisos` (`lib/atascos.ts`: 20min sin GPS con pendientes,
  dedup 90min, push a admins). `/api/cron/atascos` existe pero NO está en `vercel.json`
  (limitación Hobby — documentado en el propio endpoint).
- Recuperación de contraseña: `/recuperar` + `/actualizar-clave` (redirect URLs ya
  configuradas en Supabase).
- Cron diario `/api/cron/recurrentes` (05:30 Bolivia) genera pedidos de clientes recurrentes.

## n8n / WhatsApp (pendiente del usuario)

- MCP de n8n conectado (instancia `revorol.app.n8n.cloud`, OAuth ya autenticado en Devin).
- Workflow **"RuO · Notificaciones WhatsApp"** (id `SFWSFolFo9VzkmYH`): webhook
  `/ruo-notificaciones` → normaliza teléfonos (+591) → Meta Cloud API. Eventos de RuO:
  `en_camino`, `entregado`, `fallido`, `proximo`.
- **Falta del usuario**: en Meta Business obtener Phone Number ID + token permanente,
  pegarlos en la credencial del nodo n8n, crear y aprobar 4 plantillas (`ruo_en_camino`,
  `ruo_proximo`, `ruo_entregado`, `ruo_fallido` — textos en el historial), activar el
  workflow y pegar la URL de producción en RuO → Config → Notificaciones.

## Decisiones de producto ya tomadas (no reabrir sin motivo)

- Base de datos local/externa: **descartada** (será add-on enterprise cuando un cliente la pague).
- Tiendas de apps: agendado (PWA ya instalable; TWA para Android, Capacitor para iOS).
- Agente IA por WhatsApp: agendado a futuro.
- Reportes viven dentro de Resumen (tabs), choferes dentro de Logística — no separar de nuevo.

## Estado al último commit (dic 2025)

Todo en producción y verificado. Últimos commits: `050a94b` (sin emojis + tooltips),
`fd46584`+`cda7927` (panel inteligente: atascos, tap largo, comparador, monitoreo),
`9e8260f` (centro de operaciones + flota/[id] + tipos de vehículo + nav).
Migraciones aplicadas en Supabase hasta `migration-perfil-telefono.sql` inclusive.
