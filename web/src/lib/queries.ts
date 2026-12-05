import 'server-only';
import { and, asc, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { destinations, vehicles, workdays } from '@/db/schema';
import { planRoute, RoutingServiceError, type PlannedStop } from '@/lib/services/osrm';
import { pickMinimalFleet, rebalanceCapacities, splitPool } from '@/lib/services/fleet';
import { fitsCapacity } from '@/lib/services/recurrence';
import { withDbRetry } from '@/lib/retry';
import { DestinationStatus, WorkdayStatus, aggregateRhythm, horaBolivia, todayIso, type Coordinates } from '@/lib/domain';
import type { Destination, Vehicle, Workday } from '@/db/schema';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Workday del vehículo para una fecha; la crea si no existe (seguro ante requests concurrentes). */
export async function workdayFor(vehicleId: number, date: string, companyId: string): Promise<Workday> {
    const find = () => withDbRetry(() =>
        db.select().from(workdays).where(and(eq(workdays.vehicleId, vehicleId), eq(workdays.date, date))));

    const [existing] = await find();
    if (existing) return existing;

    const [created] = await db.insert(workdays).values({ vehicleId, date, companyId }).onConflictDoNothing().returning();
    if (created) return created;

    const [raced] = await find();
    return raced;
}

export async function destinationsOf(workdayId: number): Promise<Destination[]> {
    return withDbRetry(() => db.select().from(destinations)
        .where(eq(destinations.workdayId, workdayId))
        .orderBy(asc(destinations.position), asc(destinations.id)));
}

/** Pedidos del pool (sin asignar) para una fecha. */
export async function poolFor(date: string, companyId: string): Promise<Destination[]> {
    return withDbRetry(() => db.select().from(destinations)
        .where(and(isNull(destinations.workdayId), eq(destinations.serviceDate, date), eq(destinations.status, DestinationStatus.Pending), eq(destinations.companyId, companyId))));
}

/** Fallidos del día (para reagendar). */
export async function failedFor(date: string, companyId: string): Promise<Destination[]> {
    return withDbRetry(() => db.select().from(destinations)
        .where(and(eq(destinations.serviceDate, date), eq(destinations.status, DestinationStatus.Failed), eq(destinations.companyId, companyId))));
}

interface RoutePlan {
    /** Última posición ya ocupada por paradas visitadas (entregadas o fallidas). */
    startAfter: number;
    stops: PlannedStop<Destination>[];
}

/**
 * Calcula (sin escribir nada) el orden óptimo de las paradas pendientes de un
 * workday más `incoming`. La ruta parte de la última parada visitada o, si la
 * jornada no empezó, del depósito del vehículo.
 * `excludeIds` deja fuera paradas que están por salir del workday (reasignación):
 * como no entran al plan, writePlan no las toca y conservan su estado actual.
 */
async function planWorkday(workday: Workday, vehicle: Vehicle | null, incoming: Destination[] = [], excludeIds: Set<number> = new Set()): Promise<RoutePlan> {
    const current = await destinationsOf(workday.id);
    const visited = current
        .filter((d) => d.status !== DestinationStatus.Pending)
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const pending = [
        ...current.filter((d) => d.status === DestinationStatus.Pending && !excludeIds.has(d.id)),
        ...incoming,
    ];

    const lastVisited = visited[visited.length - 1];
    const anchor: Coordinates | null = lastVisited
        ? { latitude: lastVisited.latitude, longitude: lastVisited.longitude }
        : vehicle?.depotLatitude != null && vehicle.depotLongitude != null
            ? { latitude: vehicle.depotLatitude, longitude: vehicle.depotLongitude }
            : null;

    return {
        startAfter: visited.reduce((max, d) => Math.max(max, d.position ?? 0), 0),
        stops: pending.length ? await planRoute(anchor, pending) : [],
    };
}

/** Persiste un plan: asigna las paradas al workday, numera y guarda cada tramo. */
async function writePlan(tx: Transaction, workday: Workday, plan: RoutePlan, reopen: boolean): Promise<void> {
    let position = plan.startAfter;

    for (const stop of plan.stops) {
        await tx.update(destinations).set({
            workdayId: workday.id,
            position: ++position,
            legDistanceMeters: stop.distance,
            legDurationSeconds: stop.duration,
            legGeometry: stop.geometry,
            legSteps: stop.steps,
            updatedAt: new Date(),
        }).where(eq(destinations.id, stop.item.id));
    }

    const reopening = reopen && workday.status === WorkdayStatus.Completed;

    await tx.update(workdays).set({
        status: workday.status === WorkdayStatus.Draft || reopening ? WorkdayStatus.InProgress : workday.status,
        routeVersion: sql`${workdays.routeVersion} + 1`,
        routeUpdatedAt: new Date(),
        updatedAt: new Date(),
        ...(reopening ? { completedAt: null, totalKm: null, estimatedFuelLiters: null } : {}),
    }).where(eq(workdays.id, workday.id));
}

async function vehicleOf(workday: Workday): Promise<Vehicle | null> {
    const [vehicle] = await withDbRetry(() => db.select().from(vehicles).where(eq(vehicles.id, workday.vehicleId)));
    return vehicle ?? null;
}

/**
 * (Re)optimiza las paradas pendientes de un workday con OSRM. Port de RouteOptimizer::optimize.
 * La llamada a OSRM ocurre fuera de la transacción; si falla no se toca la BD.
 */
export async function optimizeWorkday(workday: Workday): Promise<void> {
    const plan = await planWorkday(workday, await vehicleOf(workday));

    if (plan.startAfter === 0 && plan.stops.length === 0) {
        throw new RoutingServiceError('Carga al menos un destino antes de generar la ruta.');
    }

    await db.transaction((tx) => writePlan(tx, workday, plan, false));
}

/**
 * Reparte el pool de una fecha entre vehículos y optimiza cada ruta. Port de FleetOptimizer::distribute.
 * Primero se calculan todas las rutas; solo si OSRM respondió para todas se
 * escriben juntas en una transacción (todo o nada).
 */
export async function distributeFleet(date: string, companyId: string): Promise<{ assigned: number; routes: number; leftover: number }> {
    const pool = await poolFor(date, companyId);
    if (pool.length === 0) throw new RoutingServiceError('No hay pedidos pendientes de repartir en esa fecha.');

    const fleet = await withDbRetry(() => db.select().from(vehicles).where(eq(vehicles.companyId, companyId)));
    if (fleet.length === 0) throw new RoutingServiceError('No hay vehículos disponibles para repartir.');

    const fleetVehicles = fleet.map((v) => ({
        id: v.id,
        depot: v.depotLatitude != null && v.depotLongitude != null
            ? { latitude: v.depotLatitude, longitude: v.depotLongitude }
            : null,
        capacityUnits: v.capacityUnits,
    }));
    // Reparto inteligente: solo salen los vehículos necesarios para la demanda.
    const needed = pickMinimalFleet(pool, fleetVehicles, (d) => d.demandUnits);
    const rough = splitPool(pool, needed);
    const { groups, leftover } = rebalanceCapacities(rough, needed, (d) => d.demandUnits);
    // Los que no cupieron vuelven al pool: no se les asigna workday.
    const leftoverIds = new Set(leftover.map((d) => d.id));
    for (const [vehicleId, items] of groups) {
        groups.set(vehicleId, items.filter((d) => !leftoverIds.has(d.id)));
    }

    const byId = new Map(fleet.map((v) => [v.id, v]));
    const plans: { workday: Workday; plan: RoutePlan; assigned: number }[] = [];

    for (const [vehicleId, items] of groups) {
        if (items.length === 0) continue;
        const vehicle = byId.get(vehicleId)!;
        const workday = await workdayFor(vehicle.id, date, companyId);
        plans.push({ workday, plan: await planWorkday(workday, vehicle, items), assigned: items.length });
    }

    await db.transaction(async (tx) => {
        for (const { workday, plan } of plans) {
            await writePlan(tx, workday, plan, true);
        }
    });

    return {
        assigned: plans.reduce((sum, p) => sum + p.assigned, 0),
        routes: plans.length,
        leftover: leftover.length,
    };
}

/**
 * Mueve una parada pendiente a la ruta del vehículo destino: reasignación en
 * plena jornada (horas pico) o asignación manual desde el pool. Ambas rutas se
 * recalculan con OSRM ANTES de escribir: si el servicio falla, nada cambia.
 * Respeta la capacidad del vehículo destino. Devuelve el workday destino.
 */
export async function moveStopToVehicle(destinationId: number, targetVehicleId: number, companyId: string): Promise<Workday> {
    const [dest] = await withDbRetry(() => db.select().from(destinations)
        .where(and(eq(destinations.id, destinationId), eq(destinations.companyId, companyId))));
    if (!dest) throw new RoutingServiceError('Pedido no encontrado.');
    if (dest.status !== DestinationStatus.Pending) throw new RoutingServiceError('Solo las paradas pendientes pueden moverse.');

    const [targetVehicle] = await withDbRetry(() => db.select().from(vehicles)
        .where(and(eq(vehicles.id, targetVehicleId), eq(vehicles.companyId, companyId))));
    if (!targetVehicle) throw new RoutingServiceError('Vehículo no encontrado.');

    const [sourceWorkday] = dest.workdayId
        ? await withDbRetry(() => db.select().from(workdays).where(eq(workdays.id, dest.workdayId!)))
        : [];
    if (sourceWorkday?.vehicleId === targetVehicleId) {
        throw new RoutingServiceError('Ese pedido ya está en la ruta de ese vehículo.');
    }

    const targetWorkday = await workdayFor(targetVehicleId, dest.serviceDate, companyId);

    // Capacidad: la carga actual son las unidades de las paradas pendientes del destino.
    if (targetVehicle.capacityUnits != null) {
        const current = await destinationsOf(targetWorkday.id);
        const load = current.filter((d) => d.status === DestinationStatus.Pending).reduce((sum, d) => sum + d.demandUnits, 0);
        if (!fitsCapacity(targetVehicle.capacityUnits, load, dest.demandUnits)) {
            throw new RoutingServiceError(`No cabe en «${targetVehicle.name}»: capacidad ${targetVehicle.capacityUnits} unidades y ya lleva ${load}.`);
        }
    }

    // Planes calculados fuera de la transacción (todo o nada ante un fallo de OSRM).
    const targetPlan = await planWorkday(targetWorkday, targetVehicle, [dest]);

    let sourcePlan: RoutePlan | null = null;
    if (sourceWorkday) {
        const sourceVehicle = await vehicleOf(sourceWorkday);
        const plan = await planWorkday(sourceWorkday, sourceVehicle, [], new Set([dest.id]));
        if (plan.stops.length > 0) sourcePlan = plan;
    }

    await db.transaction(async (tx) => {
        if (sourceWorkday && sourcePlan) await writePlan(tx, sourceWorkday, sourcePlan, false);
        await writePlan(tx, targetWorkday, targetPlan, true);
    });

    // Si la ruta de origen se quedó sin pendientes, se cierra sola (con sus km).
    if (sourceWorkday) {
        const [fresh] = await db.select().from(workdays).where(eq(workdays.id, sourceWorkday.id));
        if (fresh) await maybeCloseWorkday(fresh);
    }

    return targetWorkday;
}

/** Cierra la jornada si todas las paradas terminaron; calcula km y combustible. */
export async function maybeCloseWorkday(workday: Workday): Promise<void> {
    const all = await destinationsOf(workday.id);
    if (all.length === 0 || all.some((d) => d.status === DestinationStatus.Pending)) return;

    const totalMeters = all.reduce((sum, d) => sum + (d.legDistanceMeters ?? 0), 0);
    const vehicle = await vehicleOf(workday);
    const totalKm = Math.round((totalMeters / 1000) * 100) / 100;
    const fuel = vehicle ? Math.round(totalKm * Number(vehicle.fuelLitersPerKm) * 100) / 100 : null;

    await db.update(workdays).set({
        status: WorkdayStatus.Completed,
        completedAt: new Date(),
        totalKm: String(totalKm),
        estimatedFuelLiters: fuel != null ? String(fuel) : null,
        updatedAt: new Date(),
    }).where(eq(workdays.id, workday.id));
}

/** ETA estimado de un destino: ahora + suma de duraciones de tramos pendientes hasta él. */
/** Minutos que el chofer pasa en cada parada (estacionar, entregar, firmar). */
const SERVICE_MINUTES_PER_STOP = 5;

export function etaFor(ordered: Destination[], target: Destination): number | null {
    if (target.status !== DestinationStatus.Pending) return null;
    const pos = target.position ?? ordered.length;
    const ahead = ordered.filter((d) => d.status === DestinationStatus.Pending && (d.position ?? 0) <= pos);
    const driving = ahead.reduce((sum, d) => sum + (d.legDurationSeconds ?? 0), 0);
    // Servicio en las paradas previas; en la propia no cuenta porque la ETA es la llegada.
    const service = Math.max(0, ahead.length - 1) * SERVICE_MINUTES_PER_STOP * 60;
    return Date.now() + (driving + service) * 1000;
}

/** Minutos hasta la ETA redondeados (0 si ya pasó); null cuando no hay ETA. */
export function etaMinutesFor(ordered: Destination[], target: Destination): number | null {
    const eta = etaFor(ordered, target);
    return eta ? Math.max(0, Math.round((eta - Date.now()) / 60000)) : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Destino por su token público; un token mal formado no llega a la BD (evita un error de cast a uuid). */
export async function destinationByToken(token: string) {
    if (!UUID.test(token)) return null;
    const [dest] = await withDbRetry(() => db.select().from(destinations).where(eq(destinations.publicToken, token)));
    return dest ?? null;
}

export const trackingUrl = (token: string, base: string) => `${base}/seguimiento/${token}`;

export { todayIso };

/**
 * Ritmo de entregas para el comparador de jornada: consulta las entregas de
 * los últimos 14 días y las agrega con aggregateRhythm.
 */
export async function deliveryRhythm(companyId: string, date: string): Promise<{ dia: number[]; tipico: number[]; horaActual: number | null }> {
    const desde = new Date(Date.now() - 14 * 86_400_000);
    const rows = await db.select({ at: destinations.completedAt, date: workdays.date })
        .from(destinations)
        .innerJoin(workdays, eq(destinations.workdayId, workdays.id))
        .where(and(
            eq(destinations.companyId, companyId),
            eq(destinations.status, DestinationStatus.Completed),
            gte(destinations.completedAt, desde),
        ));

    const { dia, tipico } = aggregateRhythm(rows, date);
    const horaActual = date === todayIso() ? horaBolivia(new Date()) : null;
    return { dia, tipico, horaActual };
}
