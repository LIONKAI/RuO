/**
 * Lógica pura de clientes frecuentes y recurrencia semanal.
 * Sin acceso a BD: funciones testeables que las acciones y páginas componen.
 */

/** Día de la semana (0 = domingo … 6 = sábado) de una fecha ISO YYYY-MM-DD. */
export function weekdayOfDate(isoDate: string): number {
    // Mediodía UTC: el día civil es inequívoco sin importar la zona horaria.
    return new Date(`${isoDate}T12:00:00Z`).getUTCDay();
}

export const weekdayLabels = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

interface RecurringLike {
    active: boolean;
    weekdays: number[];
}

/** Clientes activos cuyo reparto toca en la fecha dada. */
export function customersDueOn<T extends RecurringLike>(customers: T[], isoDate: string): T[] {
    const day = weekdayOfDate(isoDate);
    return customers.filter((c) => c.active && c.weekdays.includes(day));
}

/** Teléfono reducido a dígitos (sin espacios, +, guiones ni paréntesis). */
export function normalizePhone(phone: string | null | undefined): string {
    return (phone ?? '').replace(/\D/g, '');
}

/**
 * ¿Dos teléfonos son del mismo cliente? En Bolivia el móvil son 8 dígitos y
 * a veces se anota con el prefijo 591: se comparan los últimos 8 dígitos.
 */
export function phonesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
    const da = normalizePhone(a);
    const db = normalizePhone(b);
    if (da.length < 8 || db.length < 8) return false;
    return da.slice(-8) === db.slice(-8);
}

/**
 * ¿Cabe `added` unidades más en el vehículo? capacity null = sin límite.
 * La carga actual son las unidades de las paradas pendientes ya asignadas.
 */
export function fitsCapacity(capacity: number | null | undefined, currentLoad: number, added: number): boolean {
    if (capacity == null) return true;
    return currentLoad + added <= capacity;
}

/** Resumen corto de los días de reparto, p. ej. "Lun · Mié · Vie". */
export function weekdaysSummary(weekdays: number[]): string {
    if (weekdays.length === 0) return 'Sin recurrencia';
    return [...weekdays].sort((a, b) => a - b).map((d) => weekdayLabels[d] ?? '?').join(' · ');
}
