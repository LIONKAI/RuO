import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { profiles, vehicles, workdays } from '@/db/schema';
import { currentUser } from '@/lib/supabase';
import { todayIso, UserRole, WorkdayStatus } from '@/lib/domain';

/**
 * GET /api/flota — posiciones GPS del día para el mapa en vivo del admin.
 * El chofer reporta cada ~15s vía GpsReporter → workdays.last_latitude;
 * aquí el panel de flota las consulta por polling sin recargar la página.
 */
export async function GET() {
    const user = await currentUser();
    if (!user || user.role !== UserRole.Admin || !user.companyId) {
        return Response.json({ ok: false, error: 'Sesión no válida.' }, { status: 401 });
    }
    if (!user.features.liveGps) return Response.json({ ok: true, posiciones: [] });

    const rows = await db
        .select({
            id: vehicles.id,
            vehiculo: vehicles.name,
            chofer: profiles.name,
            estado: workdays.status,
            lat: workdays.lastLatitude,
            lng: workdays.lastLongitude,
            at: workdays.lastPositionAt,
        })
        .from(workdays)
        .innerJoin(vehicles, eq(vehicles.id, workdays.vehicleId))
        .leftJoin(profiles, eq(profiles.id, vehicles.driverId))
        .where(and(eq(workdays.companyId, user.companyId), eq(workdays.date, todayIso())));

    return Response.json(
        {
            ok: true,
            posiciones: rows
                .filter((r) => r.lat != null && r.lng != null)
                .map((r) => ({
                    id: r.id,
                    vehiculo: r.vehiculo,
                    chofer: r.chofer,
                    enCurso: r.estado === WorkdayStatus.InProgress,
                    lat: r.lat,
                    lng: r.lng,
                    at: r.at?.toISOString() ?? null,
                })),
        },
        { headers: { 'Cache-Control': 'no-store' } },
    );
}
