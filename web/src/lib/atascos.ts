import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { destinations, notifications, vehicles, workdays } from '@/db/schema';
import { pushToAdmins } from '@/lib/push';
import { DestinationStatus, WorkdayStatus, todayIso } from '@/lib/domain';

/** Minutos sin señal GPS (con entregas pendientes) para considerar el vehículo atascado. */
export const ATASCO_MINUTOS = 20;
/** No repetir el aviso del mismo vehículo dentro de esta ventana. */
const DEDUP_MINUTOS = 90;

/**
 * Detecta vehículos en ruta que llevan ATASCO_MINUTOS sin reportar GPS teniendo
 * entregas pendientes, y deja un aviso en la campana + push a los admins.
 * Idempotente: no repite el aviso del mismo vehículo dentro de DEDUP_MINUTOS.
 * Devuelve cuántos avisos nuevos insertó. Pensado para correr en cron y también
 * en caliente cuando el admin consulta sus avisos.
 */
export async function detectarAtascos(companyId: string, liveGpsEnabled: boolean): Promise<number> {
    if (!liveGpsEnabled) return 0;

    const today = todayIso();
    const rows = await db.select({ day: workdays, vehicle: vehicles })
        .from(workdays)
        .innerJoin(vehicles, eq(vehicles.id, workdays.vehicleId))
        .where(and(eq(workdays.companyId, companyId), eq(workdays.date, today), eq(workdays.status, WorkdayStatus.InProgress)));
    if (rows.length === 0) return 0;

    const limite = Date.now() - ATASCO_MINUTOS * 60_000;
    const dedupDesde = new Date(Date.now() - DEDUP_MINUTOS * 60_000);
    let insertados = 0;

    for (const { day, vehicle } of rows) {
        const fresca = day.lastPositionAt != null && day.lastPositionAt.getTime() > limite;
        if (fresca) continue;

        const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(destinations)
            .where(and(eq(destinations.workdayId, day.id), eq(destinations.status, DestinationStatus.Pending)));
        const pendientes = Number(n);
        if (pendientes === 0) continue;

        const url = `/admin/flota/${vehicle.id}?fecha=${today}`;
        const [previo] = await db.select({ id: notifications.id }).from(notifications)
            .where(and(
                eq(notifications.companyId, companyId),
                eq(notifications.type, 'atasco'),
                eq(notifications.url, url),
                gte(notifications.createdAt, dedupDesde),
            ))
            .orderBy(desc(notifications.createdAt))
            .limit(1);
        if (previo) continue;

        const sinSenal = day.lastPositionAt == null
            ? 'sin señal GPS desde que arrancó'
            : `sin señal GPS hace ${Math.round((Date.now() - day.lastPositionAt.getTime()) / 60_000)} min`;
        const title = `⚠ Posible atasco: ${vehicle.name}`;
        const body = `${pendientes} parada${pendientes === 1 ? '' : 's'} pendiente${pendientes === 1 ? '' : 's'} · ${sinSenal}. Revisa si necesita ayuda o reasigna sus entregas.`;

        await db.insert(notifications).values({ companyId, type: 'atasco', title, body, url });
        try {
            await pushToAdmins(companyId, { title, body, url: '/admin', tag: `ruo-atasco-${vehicle.id}-${today}` });
        } catch (error) {
            console.error('[atascos/push]', error);
        }
        insertados += 1;
    }
    return insertados;
}
