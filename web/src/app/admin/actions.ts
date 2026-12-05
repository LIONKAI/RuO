"use server";

import { and, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { companies, destinations, profiles, vehicles, workdays } from '@/db/schema';
import { geocode } from '@/lib/services/geocoder';
import { RoutingServiceError } from '@/lib/services/osrm';
import { distributeFleet, moveStopToVehicle, optimizeWorkday, todayIso } from '@/lib/queries';
import { customerIdForPhone } from '@/lib/customers';
import { requireAdmin } from '@/lib/auth';
import { pushToProfile } from '@/lib/push';
import { notifyCompany, payloadFor } from '@/lib/notify';
import { formId, isUniqueViolation } from '@/lib/guards';
import { DestinationStatus, UserRole, WorkdayStatus, isIsoDate } from '@/lib/domain';

// Nota: redirect() funciona lanzando una excepción interna de Next, así que
// nunca se llama dentro de un try/catch: el catch la atraparía como si fuera
// un error. Cada acción calcula la URL de destino y redirige al final.

const withMessage = (url: string, key: 'ok' | 'error', message: string) =>
    `${url}${url.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(message)}`;

const messageOf = (error: unknown, fallback: string) =>
    error instanceof RoutingServiceError ? error.message : fallback;

/** Fecha del formulario si es válida (YYYY-MM-DD); hoy en Bolivia si no. */
const dateFrom = (formData: FormData, key = 'date'): string => {
    const value = formData.get(key);
    return isIsoDate(value) ? value : todayIso();
};

const text = (formData: FormData, key: string, max = 255): string =>
    String(formData.get(key) ?? '').trim().slice(0, max);

/** Coordenadas pegadas a mano, o null si no vinieron o no son válidas. */
const manualCoordinates = (formData: FormData): { latitude: number; longitude: number } | null => {
    const rawLatitude = String(formData.get('latitude') ?? '').trim();
    const rawLongitude = String(formData.get('longitude') ?? '').trim();
    if (!rawLatitude || !rawLongitude) return null;

    const latitude = Number(rawLatitude);
    const longitude = Number(rawLongitude);
    const valid = Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
    return valid ? { latitude, longitude } : null;
};

export async function createDestination(formData: FormData) {
    const { companyId } = await requireAdmin();
    const date = dateFrom(formData);
    const back = `/admin/pedidos?fecha=${date}`;

    const address = text(formData, 'address', 300);
    const reference = text(formData, 'reference', 120);
    const phone = text(formData, 'phone', 30) || null;
    if (!address || !reference) redirect(withMessage(back, 'error', 'Dirección y referencia son obligatorias.'));

    let target = back;
    try {
        const coords = manualCoordinates(formData) ?? await geocode(address);
        if (!coords) {
            target = withMessage(back, 'error', `No se encontró «${address}» en el mapa. Sé más específico o pega coordenadas.`);
        } else {
            await db.insert(destinations).values({
                companyId,
                address,
                reference,
                phone,
                customerId: await customerIdForPhone(companyId, phone),
                ...orderDetails(formData),
                ...coords,
                serviceDate: date,
            });
            revalidatePath('/admin/pedidos');
        }
    } catch (error) {
        console.error('[createDestination]', error);
        target = withMessage(back, 'error', messageOf(error, 'No se pudo guardar el pedido.'));
    }

    redirect(target);
}


/** Monto, demanda, ventana y notas leídos del formulario de pedido (compartido entre crear y editar).
 *  Si el campo ni siquiera viene en el form (función desactivada en Config),
 *  se conserva el valor existente en vez de pisarlo con null. */
const orderDetails = (formData: FormData, existing?: { amountToCollect: string | null; demandUnits: number; windowStart: string | null; windowEnd: string | null; notes: string | null }) => {
    const absent = (key: string) => formData.get(key) === null;
    const keep = <T>(key: string, prev: T, fallback: T) => (absent(key) && existing ? prev : fallback);
    const amount = Number(formData.get('amount'));
    const demandRaw = Number(formData.get('demand_units'));
    const hhmm = (v: FormDataEntryValue | null) => {
        const str = String(v ?? '').trim();
        return /^([01]\d|2[0-3]):[0-5]\d$/.test(str) ? str : null;
    };
    return {
        amountToCollect: keep('amount', existing?.amountToCollect ?? null, Number.isFinite(amount) && amount > 0 ? String(Math.min(amount, 999999)) : null),
        demandUnits: keep('demand_units', existing?.demandUnits ?? 1, Number.isFinite(demandRaw) && demandRaw >= 1 ? Math.min(Math.round(demandRaw), 1000) : 1),
        windowStart: keep('window_start', existing?.windowStart ?? null, hhmm(formData.get('window_start'))),
        windowEnd: keep('window_end', existing?.windowEnd ?? null, hhmm(formData.get('window_end'))),
        notes: keep('notes', existing?.notes ?? null, text(formData, 'notes', 300) || null),
    };
};

/** Edita un pedido que sigue en el pool. Los ya asignados a una ruta no se tocan. */
export async function updateDestination(formData: FormData) {
    const { companyId } = await requireAdmin();
    const date = dateFrom(formData);
    const back = `/admin/pedidos?fecha=${date}`;
    const id = formId(formData, 'id');
    if (!id) redirect(back);

    const [existing] = await db.select().from(destinations).where(and(eq(destinations.id, id), eq(destinations.companyId, companyId)));
    if (!existing) redirect(withMessage(back, 'error', 'Pedido no encontrado.'));
    if (existing.workdayId !== null) redirect(withMessage(back, 'error', 'Ese pedido ya está en una ruta; edítalo reasignándolo primero.'));

    const address = text(formData, 'address', 300);
    const reference = text(formData, 'reference', 120);
    const phone = text(formData, 'phone', 30) || null;
    if (!address || !reference) redirect(withMessage(`/admin/pedidos/${id}`, 'error', 'Dirección y referencia son obligatorias.'));

    let target = `/admin/pedidos/${id}`;
    try {
        let coords = manualCoordinates(formData);
        if (!coords && address !== existing.address) {
            coords = await geocode(address);
            if (!coords) throw new RoutingServiceError(`No se encontró «${address}» en el mapa. Sé más específico o marca el punto en el mapa.`);
        }

        await db.update(destinations).set({
            address,
            reference,
            phone,
            customerId: await customerIdForPhone(companyId, phone),
            ...(coords ?? {}),
            ...orderDetails(formData, existing),
            updatedAt: new Date(),
        }).where(and(eq(destinations.id, id), eq(destinations.companyId, companyId)));

        revalidatePath('/admin/pedidos');
        target = withMessage(back, 'ok', `Pedido «${reference}» actualizado.`);
    } catch (error) {
        console.error('[updateDestination]', error);
        target = withMessage(`/admin/pedidos/${id}`, 'error', messageOf(error, 'No se pudo guardar el pedido.'));
    }

    redirect(target);
}

/** Elimina un pedido que sigue en el pool (los ya asignados a una ruta no se tocan). */
export async function deleteDestination(formData: FormData) {
    const { companyId } = await requireAdmin();
    const date = dateFrom(formData);
    const back = `/admin/pedidos?fecha=${date}`;
    const id = formId(formData, 'id');
    if (!id) redirect(back);

    const removed = await db.delete(destinations)
        .where(and(eq(destinations.id, id), isNull(destinations.workdayId), eq(destinations.companyId, companyId)))
        .returning({ id: destinations.id });

    revalidatePath('/admin/pedidos');
    redirect(removed.length ? back : withMessage(back, 'error', 'Ese pedido ya fue asignado a una ruta.'));
}

/** Devuelve un fallido al pool para otra fecha. */
export async function requeueDestination(formData: FormData) {
    const { companyId } = await requireAdmin();
    const date = dateFrom(formData);
    const back = `/admin/pedidos?fecha=${date}`;
    const id = formId(formData, 'id');
    const newDate = dateFrom(formData, 'service_date');
    if (!id) redirect(back);

    const requeued = await db.update(destinations).set({
        workdayId: null,
        serviceDate: newDate,
        status: DestinationStatus.Pending,
        position: null,
        legDistanceMeters: null,
        legDurationSeconds: null,
        legGeometry: null,
        legSteps: null,
        failureReason: null,
        failedAt: null,
        updatedAt: new Date(),
    }).where(and(eq(destinations.id, id), eq(destinations.status, DestinationStatus.Failed), eq(destinations.companyId, companyId)))
        .returning({ id: destinations.id });

    revalidatePath('/admin/pedidos');
    redirect(requeued.length ? back : withMessage(back, 'error', 'Solo los destinos fallidos pueden volver a la cola.'));
}

export async function distribute(formData: FormData) {
    const { companyId } = await requireAdmin();
    const date = dateFrom(formData);
    const back = `/admin/pedidos?fecha=${date}`;

    let target: string;
    try {
        const result = await distributeFleet(date, companyId);

        try {
            const perDriver = await db.select({
                driverId: vehicles.driverId,
                stops: sql<number>`count(${destinations.id})`,
            }).from(workdays)
                .innerJoin(vehicles, eq(vehicles.id, workdays.vehicleId))
                .innerJoin(destinations, and(eq(destinations.workdayId, workdays.id), eq(destinations.status, DestinationStatus.Pending)))
                .where(and(eq(workdays.companyId, companyId), eq(workdays.date, date)))
                .groupBy(vehicles.driverId);
            await Promise.allSettled(
                perDriver.filter((r) => r.driverId).map((r) =>
                    pushToProfile(r.driverId!, {
                        title: 'Ruta del día lista',
                        body: `Tienes ${r.stops} entregas asignadas para hoy.`,
                        url: '/chofer',
                        tag: `ruo-ruta-${date}`,
                    })),
            );
            const asignados = await db.select().from(destinations)
                .where(and(eq(destinations.companyId, companyId), eq(destinations.serviceDate, date), eq(destinations.status, DestinationStatus.Pending)));
            const conTelefono = asignados.filter((d) => d.phone);
            if (conTelefono.length > 0) {
                await notifyCompany(companyId, conTelefono.map((d) => payloadFor('en_camino', '', d)));
            }
        } catch (error) {
            console.error('[distribute/push]', error);
        }

        revalidatePath('/admin');
        revalidatePath('/admin/pedidos');
        const aviso = result.leftover > 0 ? `. Ojo: ${result.leftover} no cupieron en la capacidad de la flota y quedaron en el pool` : '';
        target = withMessage(back, 'ok', `${result.assigned} pedidos repartidos en ${result.routes} rutas${aviso}`);
    } catch (error) {
        console.error('[distribute]', error);
        target = withMessage(back, 'error', messageOf(error, 'Error al repartir los pedidos.'));
    }

    redirect(target);
}

/**
 * Reasignación rápida: mueve una parada pendiente a la ruta de otro vehículo
 * (o asigna directo desde el pool). Pensada para horas pico: dos clics y la
 * ruta del chofer destino se recalcula sola.
 */
export async function assignDestination(formData: FormData) {
    const { user, companyId } = await requireAdmin();
    const date = dateFrom(formData);
    const origin = text(formData, 'origin', 10);
    const back = origin === 'flota' ? `/admin?fecha=${date}` : `/admin/pedidos?fecha=${date}`;
    if (!user.features.reassignment) redirect(withMessage(back, 'error', 'La reasignación está desactivada en Config.'));

    const id = formId(formData, 'id');
    const vehicleId = formId(formData, 'vehicle_id');
    if (!id || !vehicleId) redirect(back);

    let target: string;
    try {
        // Si venía del pool, el cliente aún no tiene aviso de "en camino": se envía aquí.
        const [before] = await db.select({ workdayId: destinations.workdayId }).from(destinations).where(eq(destinations.id, id));
        const veniaDelPool = before?.workdayId == null;

        await moveStopToVehicle(id, vehicleId, companyId);

        try {
            const [driverRow] = await db.select({ driverId: vehicles.driverId }).from(vehicles).where(eq(vehicles.id, vehicleId));
            if (driverRow?.driverId) {
                await pushToProfile(driverRow.driverId, {
                    title: 'Nueva parada en tu ruta',
                    body: 'Te asignaron una entrega en plena jornada. Revisa tu ruta actualizada.',
                    url: '/chofer',
                    tag: `ruo-reasignado-${id}`,
                });
            }
            if (veniaDelPool) {
                const [dest] = await db.select().from(destinations).where(eq(destinations.id, id));
                if (dest?.phone) await notifyCompany(companyId, [payloadFor('en_camino', '', dest)]);
            }
        } catch (error) {
            console.error('[assignDestination/push]', error);
        }

        revalidatePath('/admin');
        revalidatePath('/admin/pedidos');
        target = withMessage(back, 'ok', 'Pedido reasignado y ruta recalculada.');
    } catch (error) {
        console.error('[assignDestination]', error);
        target = withMessage(back, 'error', messageOf(error, 'No se pudo reasignar el pedido.'));
    }

    redirect(target);
}

export async function optimizeRoute(formData: FormData) {
    const { companyId } = await requireAdmin();
    const date = dateFrom(formData);
    const back = `/admin?fecha=${date}`;
    const workdayId = formId(formData, 'workday_id');

    const [workday] = workdayId ? await db.select().from(workdays).where(and(eq(workdays.id, workdayId), eq(workdays.companyId, companyId))) : [];
    if (!workday) redirect(withMessage(back, 'error', 'Jornada no encontrada.'));

    let target: string;
    try {
        await optimizeWorkday(workday);
        revalidatePath('/admin');
        target = withMessage(back, 'ok', 'Ruta reoptimizada');
    } catch (error) {
        console.error('[optimizeRoute]', error);
        target = withMessage(back, 'error', messageOf(error, 'Error al optimizar la ruta.'));
    }

    redirect(target);
}

/** Datos de vehículo leídos del formulario (compartido entre crear y editar).
 *  Si `capacity_units` no viene en el form (función desactivada), conserva el existente. */
async function vehicleInput(formData: FormData, companyId: string, existing?: { capacityUnits: number | null }) {
    const name = text(formData, 'name', 80);
    const plate = text(formData, 'plate', 20).toUpperCase();
    const fuel = Number(formData.get('fuel_liters_per_km'));
    const depotAddress = text(formData, 'depot_address', 300) || null;
    if (!name || !plate) throw new RoutingServiceError('Nombre y placa son obligatorios.');

    const capacityRaw = Number(formData.get('capacity_units'));
    const capacityUnits = formData.get('capacity_units') === null && existing
        ? existing.capacityUnits
        : Number.isFinite(capacityRaw) && capacityRaw > 0 ? Math.min(Math.round(capacityRaw), 10000) : null;

    let driverId: string | null = null;
    const driverIdRaw = text(formData, 'driver_id', 40) || null;
    if (driverIdRaw) {
        const [driver] = await db.select().from(profiles).where(eq(profiles.id, driverIdRaw)).limit(1);
        if (!driver || driver.companyId !== companyId) throw new RoutingServiceError('El chofer seleccionado no existe.');
        if (driver.role !== UserRole.Driver) throw new RoutingServiceError('Ese usuario no tiene rol de chofer.');
        driverId = driver.id;
    }

    const typeRaw = text(formData, 'type', 20);
    const type = ['auto', 'camioneta', 'camion', 'moto', 'furgon'].includes(typeRaw) ? typeRaw : 'camioneta';

    return {
        name,
        plate,
        type,
        capacityUnits,
        fuelLitersPerKm: String(Number.isFinite(fuel) && fuel > 0 && fuel < 10 ? fuel : 0.1),
        driverId,
        depotAddress,
    };
}

/**
 * Resuelve las coordenadas del depósito: las marcadas en el mapa o, si el
 * marcador está vacío, geocodificando la dirección. En edición los inputs
 * ya vienen pre-cargados con el punto guardado, así que se conservan solos.
 */
async function resolveDepot(formData: FormData, depotAddress: string | null) {
    const manual = manualCoordinates(formData);
    if (manual) return manual;
    if (!depotAddress) return null;
    const depot = await geocode(depotAddress);
    if (!depot) throw new RoutingServiceError(`No se encontró el depósito «${depotAddress}». Márcalo tocando el mapa.`);
    return depot;
}

export async function createVehicle(formData: FormData) {
    const { companyId } = await requireAdmin();
    const back = '/admin/vehiculos';

    let target = back;
    try {
        const [company] = await db.select().from(companies).where(eq(companies.id, companyId));
        const [{ n: vehiculosActuales }] = await db.select({ n: sql<number>`count(*)` }).from(vehicles).where(eq(vehicles.companyId, companyId));
        if (company && Number(vehiculosActuales) >= company.maxVehicles) {
            throw new RoutingServiceError(`Tu plan ${company.plan} permite hasta ${company.maxVehicles} vehículos. Escríbenos para ampliarlo.`);
        }

        const input = await vehicleInput(formData, companyId);
        const depot = await resolveDepot(formData, input.depotAddress);

        await db.insert(vehicles).values({
            companyId,
            ...input,
            depotLatitude: depot?.latitude ?? null,
            depotLongitude: depot?.longitude ?? null,
        });
        revalidatePath(back);
    } catch (error) {
        // El error real queda en los logs de Vercel; al usuario solo le llega
        // un mensaje accionable. Sin esto, cualquier falla inesperada es invisible.
        console.error('[createVehicle]', error);
        const message = isUniqueViolation(error)
            ? 'Ya existe un vehículo con esa placa o ese chofer ya tiene vehículo asignado.'
            : messageOf(error, 'No se pudo crear el vehículo.');
        target = withMessage(back, 'error', message);
    }

    redirect(target);
}

/** Edita un vehículo existente. Misma validación que al crear, sin el límite del plan. */
export async function updateVehicle(formData: FormData) {
    const { companyId } = await requireAdmin();
    const back = '/admin/vehiculos';
    const id = formId(formData, 'id');
    if (!id) redirect(back);

    const [existing] = await db.select().from(vehicles).where(and(eq(vehicles.id, id), eq(vehicles.companyId, companyId)));
    if (!existing) redirect(withMessage(back, 'error', 'Vehículo no encontrado.'));

    let target = `/admin/vehiculos/${id}`;
    try {
        const input = await vehicleInput(formData, companyId, existing);
        const depot = await resolveDepot(formData, input.depotAddress);

        await db.update(vehicles).set({
            ...input,
            depotLatitude: depot?.latitude ?? null,
            depotLongitude: depot?.longitude ?? null,
            updatedAt: new Date(),
        }).where(and(eq(vehicles.id, id), eq(vehicles.companyId, companyId)));

        revalidatePath(back);
        target = withMessage(back, 'ok', `Vehículo «${input.name}» actualizado.`);
    } catch (error) {
        console.error('[updateVehicle]', error);
        const message = isUniqueViolation(error)
            ? 'Ya existe un vehículo con esa placa o ese chofer ya tiene vehículo asignado.'
            : messageOf(error, 'No se pudo guardar el vehículo.');
        target = withMessage(`/admin/vehiculos/${id}`, 'error', message);
    }

    redirect(target);
}

/** Elimina un vehículo. Se bloquea si tiene una ruta en curso (borraría sus entregas en cascada). */
export async function deleteVehicle(formData: FormData) {
    const { companyId } = await requireAdmin();
    const back = '/admin/vehiculos';
    const id = formId(formData, 'id');
    if (!id) redirect(back);

    const [running] = await db.select({ id: workdays.id }).from(workdays)
        .where(and(eq(workdays.vehicleId, id), eq(workdays.status, WorkdayStatus.InProgress), eq(workdays.companyId, companyId)))
        .limit(1);
    if (running) redirect(withMessage(back, 'error', 'Ese vehículo tiene una ruta en curso; termínala antes de eliminarlo.'));

    await db.delete(vehicles).where(and(eq(vehicles.id, id), eq(vehicles.companyId, companyId)));
    revalidatePath(back);
    redirect(back);
}


/**
 * Reasignación masiva: mueve TODAS las paradas pendientes de un vehículo a otro
 * (acción rápida del panel, tap largo en la tarjeta). Las que no quepan por
 * capacidad se quedan donde están y se reportan.
 */
export async function reassignAllPending(formData: FormData) {
    const { user, companyId } = await requireAdmin();
    const date = dateFrom(formData);
    const back = `/admin?fecha=${date}`;
    if (!user.features.reassignment) redirect(withMessage(back, 'error', 'La reasignación está desactivada en Config.'));

    const fromVehicleId = formId(formData, 'from_vehicle_id');
    const toVehicleId = formId(formData, 'to_vehicle_id');
    if (!fromVehicleId || !toVehicleId || fromVehicleId === toVehicleId) redirect(back);

    let target: string;
    try {
        const [sourceDay] = await db.select().from(workdays)
            .where(and(eq(workdays.vehicleId, fromVehicleId), eq(workdays.date, date), eq(workdays.companyId, companyId)));
        if (!sourceDay) redirect(withMessage(back, 'error', 'Ese vehículo no tiene jornada en esta fecha.'));

        const pendientes = await db.select({ id: destinations.id }).from(destinations)
            .where(and(eq(destinations.workdayId, sourceDay.id), eq(destinations.status, 'pending')));
        if (pendientes.length === 0) redirect(withMessage(back, 'error', 'No hay paradas pendientes para mover.'));

        let movidas = 0;
        let fallaron = 0;
        for (const parada of pendientes) {
            try {
                await moveStopToVehicle(parada.id, toVehicleId, companyId);
                movidas += 1;
            } catch (error) {
                console.error('[reassignAll/parada]', error);
                fallaron += 1;
            }
        }

        try {
            const [driverRow] = await db.select({ driverId: vehicles.driverId }).from(vehicles).where(eq(vehicles.id, toVehicleId));
            if (driverRow?.driverId && movidas > 0) {
                await pushToProfile(driverRow.driverId, {
                    title: 'Ruta reforzada',
                    body: `Te pasaron ${movidas} entrega${movidas === 1 ? '' : 's'} de otro vehículo. Revisa tu ruta actualizada.`,
                    url: '/chofer',
                    tag: `ruo-refuerzo-${sourceDay.id}`,
                });
            }
        } catch (error) {
            console.error('[reassignAll/push]', error);
        }

        revalidatePath('/admin');
        const aviso = fallaron > 0 ? ` (${fallaron} no cupieron y se quedaron)` : '';
        target = movidas > 0
            ? withMessage(back, 'ok', `${movidas} parada${movidas === 1 ? '' : 's'} movida${movidas === 1 ? '' : 's'}${aviso}`)
            : withMessage(back, 'error', `No se pudo mover ninguna parada${aviso}`);
    } catch (error) {
        console.error('[reassignAll]', error);
        target = withMessage(back, 'error', messageOf(error, 'Error al reasignar las paradas.'));
    }

    redirect(target);
}
