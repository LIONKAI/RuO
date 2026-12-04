"use server";

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { customers, destinations } from '@/db/schema';
import { geocode } from '@/lib/services/geocoder';
import { RoutingServiceError } from '@/lib/services/osrm';
import { generateRecurringFor } from '@/lib/customers';
import { requireAdmin } from '@/lib/auth';
import { formId } from '@/lib/guards';
import { isIsoDate, todayIso } from '@/lib/domain';

// Mismo patrón que admin/actions.ts: redirect() lanza, así que va fuera del try.

const withMessage = (url: string, key: 'ok' | 'error', message: string) =>
    `${url}${url.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(message)}`;

const messageOf = (error: unknown, fallback: string) =>
    error instanceof RoutingServiceError ? error.message : fallback;

const text = (formData: FormData, key: string, max = 255): string =>
    String(formData.get(key) ?? '').trim().slice(0, max);

/** Admin + función 'recurring' activa; si está apagada en Config, rebota con aviso. */
async function requireRecurring(back: string) {
    const { user, companyId } = await requireAdmin();
    if (!user.features.recurring) redirect(withMessage(back, 'error', 'Clientes recurrentes está desactivado en Config.'));
    return { user, companyId };
}

/** Datos de cliente leídos del formulario (compartido entre crear y editar).
 *  Si un campo ni siquiera viene en el form (función desactivada en Config),
 *  conserva el valor existente en vez de pisarlo con null. */
function customerInput(formData: FormData, existing?: { amountToCollect: string | null; demandUnits: number; windowStart: string | null; windowEnd: string | null; notes: string | null; weekdays: number[] }) {
    const name = text(formData, 'name', 120);
    const address = text(formData, 'address', 300);
    if (!name || !address) throw new RoutingServiceError('Nombre y dirección son obligatorios.');

    const absent = (key: string) => formData.get(key) === null;
    const amount = Number(formData.get('amount'));
    const demandRaw = Number(formData.get('demand_units'));
    const hhmm = (v: FormDataEntryValue | null) => {
        const str = String(v ?? '').trim();
        return /^([01]\d|2[0-3]):[0-5]\d$/.test(str) ? str : null;
    };

    const weekdays = formData.getAll('weekdays')
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    // La recurrencia solo existe si el cliente está activo y marcó días.
    const uniqueWeekdays = [...new Set(weekdays)].sort((a, b) => a - b);
    const noWeekdays = !formData.has('weekdays');

    return {
        name,
        phone: text(formData, 'phone', 30) || null,
        address,
        demandUnits: absent('demand_units') && existing ? existing.demandUnits
            : Number.isFinite(demandRaw) && demandRaw >= 1 ? Math.min(Math.round(demandRaw), 1000) : 1,
        amountToCollect: absent('amount') && existing ? existing.amountToCollect
            : Number.isFinite(amount) && amount > 0 ? String(Math.min(amount, 999999)) : null,
        windowStart: absent('window_start') && existing ? existing.windowStart : hhmm(formData.get('window_start')),
        windowEnd: absent('window_end') && existing ? existing.windowEnd : hhmm(formData.get('window_end')),
        weekdays: noWeekdays && existing ? existing.weekdays : uniqueWeekdays,
        notes: absent('notes') && existing ? existing.notes : text(formData, 'notes', 300) || null,
    };
}

const manualCoordinates = (formData: FormData): { latitude: number; longitude: number } | null => {
    const rawLatitude = String(formData.get('latitude') ?? '').trim();
    const rawLongitude = String(formData.get('longitude') ?? '').trim();
    if (!rawLatitude || !rawLongitude) return null;

    const latitude = Number(rawLatitude);
    const longitude = Number(rawLongitude);
    const valid = Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
    return valid ? { latitude, longitude } : null;
};

/** Coordenadas del cliente: marcadas en el mapa o geocodificadas. En edición los inputs vienen pre-cargados. */
async function resolvePoint(formData: FormData, address: string) {
    const manual = manualCoordinates(formData);
    if (manual) return manual;
    const point = await geocode(address);
    if (!point) throw new RoutingServiceError(`No se encontró «${address}» en el mapa. Sé más específico o marca el punto en el mapa.`);
    return point;
}

export async function createCustomer(formData: FormData) {
    const back = '/admin/clientes';
    const { companyId } = await requireRecurring(back);

    let target = back;
    try {
        const input = customerInput(formData);
        const point = await resolvePoint(formData, input.address);
        await db.insert(customers).values({ companyId, ...input, ...point });
        revalidatePath(back);
        target = withMessage(back, 'ok', `Cliente «${input.name}» registrado.`);
    } catch (error) {
        console.error('[createCustomer]', error);
        target = withMessage(back, 'error', messageOf(error, 'No se pudo crear el cliente.'));
    }

    redirect(target);
}

export async function updateCustomer(formData: FormData) {
    const back = '/admin/clientes';
    const { companyId } = await requireRecurring(back);
    const id = formId(formData, 'id');
    if (!id) redirect(back);

    const [existing] = await db.select().from(customers).where(and(eq(customers.id, id), eq(customers.companyId, companyId)));
    if (!existing) redirect(withMessage('/admin/clientes', 'error', 'Cliente no encontrado.'));

    let target = `/admin/clientes/${id}`;
    try {
        const input = customerInput(formData, existing);
        const point = await resolvePoint(formData, input.address);
        await db.update(customers).set({ ...input, ...point, updatedAt: new Date() })
            .where(and(eq(customers.id, id), eq(customers.companyId, companyId)));
        revalidatePath('/admin/clientes');
        target = withMessage(`/admin/clientes/${id}`, 'ok', 'Cliente actualizado.');
    } catch (error) {
        console.error('[updateCustomer]', error);
        target = withMessage(`/admin/clientes/${id}`, 'error', messageOf(error, 'No se pudo guardar el cliente.'));
    }

    redirect(target);
}

/** Activa o pausa la recurrencia del cliente sin borrarlo. */
export async function toggleCustomerActive(formData: FormData) {
    const back = '/admin/clientes';
    const { companyId } = await requireRecurring(back);
    const id = formId(formData, 'id');
    if (!id) redirect(back);

    const [existing] = await db.select().from(customers).where(and(eq(customers.id, id), eq(customers.companyId, companyId)));
    if (!existing) redirect(back);

    await db.update(customers).set({ active: !existing.active, updatedAt: new Date() })
        .where(and(eq(customers.id, id), eq(customers.companyId, companyId)));
    revalidatePath('/admin/clientes');
    redirect(`/admin/clientes/${id}`);
}

/**
 * Elimina el cliente. Los pedidos históricos NO se tocan: el vínculo
 * customer_id queda en null por el set null de la FK.
 */
export async function deleteCustomer(formData: FormData) {
    const back = '/admin/clientes';
    const { companyId } = await requireRecurring(back);
    const id = formId(formData, 'id');
    if (!id) redirect(back);

    await db.delete(customers).where(and(eq(customers.id, id), eq(customers.companyId, companyId)));
    revalidatePath('/admin/clientes');
    redirect(withMessage('/admin/clientes', 'ok', 'Cliente eliminado. Sus entregas históricas se conservan.'));
}

/** Agrega al cliente al pool de la fecha indicada (pedido de una vez, sin recurrencia). */
export async function addCustomerToPool(formData: FormData) {
    const rawDate = formData.get('date');
    const date = isIsoDate(rawDate) ? rawDate : todayIso();
    const { companyId } = await requireRecurring(`/admin/pedidos?fecha=${date}`);
    const back = `/admin/pedidos?fecha=${date}`;
    const id = formId(formData, 'customer_id');
    if (!id) redirect(back);

    const [customer] = await db.select().from(customers).where(and(eq(customers.id, id), eq(customers.companyId, companyId)));
    if (!customer) redirect(withMessage(back, 'error', 'Cliente no encontrado.'));

    const [already] = await db.select({ id: destinations.id }).from(destinations)
        .where(and(eq(destinations.customerId, id), eq(destinations.serviceDate, date), eq(destinations.companyId, companyId)))
        .limit(1);
    if (already) redirect(withMessage(back, 'error', `«${customer.name}» ya tiene un pedido ese día.`));

    await db.insert(destinations).values({
        companyId,
        customerId: customer.id,
        address: customer.address,
        reference: customer.name,
        phone: customer.phone,
        latitude: customer.latitude,
        longitude: customer.longitude,
        demandUnits: customer.demandUnits,
        amountToCollect: customer.amountToCollect,
        windowStart: customer.windowStart,
        windowEnd: customer.windowEnd,
        notes: customer.notes,
        serviceDate: date,
    });
    revalidatePath('/admin/pedidos');
    redirect(withMessage(back, 'ok', `«${customer.name}» agregado al pool.`));
}

/** Genera en el pool los pedidos recurrentes que tocan en la fecha. */
export async function generateRecurring(formData: FormData) {
    const rawDate = formData.get('date');
    const date = isIsoDate(rawDate) ? rawDate : todayIso();
    const back = `/admin/pedidos?fecha=${date}`;
    const { companyId } = await requireRecurring(back);

    let target: string;
    try {
        const created = await generateRecurringFor(date, companyId);
        revalidatePath('/admin/pedidos');
        target = created > 0
            ? withMessage(back, 'ok', `${created} pedidos recurrentes generados en el pool.`)
            : withMessage(back, 'ok', 'No había clientes recurrentes pendientes para esa fecha.');
    } catch (error) {
        console.error('[generateRecurring]', error);
        target = withMessage(back, 'error', 'No se pudieron generar los recurrentes.');
    }

    redirect(target);
}
