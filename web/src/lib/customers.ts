import 'server-only';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { customers, destinations } from '@/db/schema';
import type { Customer } from '@/db/schema';
import { withDbRetry } from '@/lib/retry';
import { customersDueOn, phonesMatch } from '@/lib/services/recurrence';

/** Clientes frecuentes de la empresa, ordenados por nombre. */
export async function customersOf(companyId: string): Promise<Customer[]> {
    return withDbRetry(() => db.select().from(customers)
        .where(eq(customers.companyId, companyId))
        .orderBy(customers.name));
}

/**
 * Matcher de clientes por teléfono precargado — para importaciones masivas
 * una sola query cubre todas las filas.
 */
export async function customerMatcherFor(companyId: string): Promise<(phone: string | null) => number | null> {
    const withPhone = await withDbRetry(() => db.select({ id: customers.id, phone: customers.phone })
        .from(customers)
        .where(eq(customers.companyId, companyId)));
    return (phone) => (phone ? withPhone.find((c) => phonesMatch(c.phone, phone))?.id ?? null : null);
}

/**
 * Vinculación automática: si el teléfono del pedido coincide con el de un
 * cliente frecuente de la empresa, devuelve su id (null si no). Así el
 * historial por cliente también recoge pedidos cargados a mano o por el bot.
 */
export async function customerIdForPhone(companyId: string, phone: string | null): Promise<number | null> {
    if (!phone) return null;
    return (await customerMatcherFor(companyId))(phone);
}

/**
 * Genera en el pool los pedidos recurrentes que tocan en `date`: clientes
 * activos cuyo día de reparto coincide y que aún no tienen ningún pedido
 * ese día (en cualquier estado — así regenerar tras borrar sí funciona,
 * pero nunca se duplica uno existente). Devuelve cuántos se crearon.
 */
export async function generateRecurringFor(date: string, companyId: string): Promise<number> {
    const due = customersDueOn(await customersOf(companyId), date);
    if (due.length === 0) return 0;

    const existing = await withDbRetry(() => db.select({ customerId: destinations.customerId })
        .from(destinations)
        .where(and(eq(destinations.companyId, companyId), eq(destinations.serviceDate, date))));
    const already = new Set(existing.map((d) => d.customerId).filter((id): id is number => id !== null));

    const pending = due.filter((c) => !already.has(c.id));
    if (pending.length === 0) return 0;

    await db.insert(destinations).values(
        pending.map((c) => ({
            companyId,
            customerId: c.id,
            address: c.address,
            reference: c.name,
            phone: c.phone,
            latitude: c.latitude,
            longitude: c.longitude,
            demandUnits: c.demandUnits,
            amountToCollect: c.amountToCollect,
            windowStart: c.windowStart,
            windowEnd: c.windowEnd,
            notes: c.notes,
            serviceDate: date,
        })),
    );

    return pending.length;
}
