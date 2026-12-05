// Dominio RuO: enums y tipos compartidos entre UI y servicios.

export const DestinationStatus = {
    Pending: 'pending',
    Completed: 'completed',
    Failed: 'failed',
} as const;
export type DestinationStatus = (typeof DestinationStatus)[keyof typeof DestinationStatus];

export const WorkdayStatus = {
    Draft: 'draft',
    InProgress: 'in_progress',
    Completed: 'completed',
} as const;
export type WorkdayStatus = (typeof WorkdayStatus)[keyof typeof WorkdayStatus];

export const UserRole = {
    Superadmin: 'superadmin',
    Admin: 'admin',
    Driver: 'driver',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const destinationStatusLabel: Record<DestinationStatus, string> = {
    pending: 'Pendiente',
    completed: 'Entregado',
    failed: 'Fallido',
};

export const workdayStatusLabel: Record<WorkdayStatus, string> = {
    draft: 'Sin iniciar',
    in_progress: 'En ruta',
    completed: 'Completada',
};

/** Tres minutos sin reporte GPS = señal perdida. */
const FLEET_FRESCO_MS = 3 * 60_000;

export type FleetState = 'activo' | 'detenido' | 'inactivo';

/**
 * Estado operativo del vehículo para la tarjeta del panel:
 * - activo: jornada en curso y (sin GPS en vivo, o señal fresca)
 * - detenido: tiene pedidos pendientes pero no está entregando (sin iniciar o señal vieja)
 * - inactivo: sin jornada, jornada cerrada, o consultando otro día
 */
export function fleetStateOf(
    day: { status: string; lastPositionAt: Date | null } | undefined,
    hasPending: boolean,
    esHoy: boolean,
    liveGps: boolean,
): FleetState {
    if (!day || !esHoy) return 'inactivo';
    if (day.status === WorkdayStatus.Completed) return 'inactivo';
    if (!hasPending && day.status !== WorkdayStatus.InProgress) return 'inactivo';
    if (day.status !== WorkdayStatus.InProgress) return 'detenido'; // asignada pero sin arrancar
    if (!liveGps) return 'activo';
    const fresh = day.lastPositionAt != null && Date.now() - day.lastPositionAt.getTime() < FLEET_FRESCO_MS;
    return fresh ? 'activo' : 'detenido';
}

/** Tipos de vehículo para el avatar del panel y logística. */
export const vehicleTypes: Record<string, string> = {
    camioneta: 'Camioneta',
    auto: 'Auto',
    camion: 'Camión',
    moto: 'Moto',
    furgon: 'Furgón',
};

/** Motivos de entrega fallida disponibles para el chofer. */
export const failureReasons: Record<string, string> = {
    customer_absent: 'Cliente ausente',
    wrong_address: 'Dirección incorrecta',
    refused: 'Entrega rechazada',
    business_closed: 'Negocio cerrado',
    other: 'Otro motivo',
};

export interface Coordinates {
    latitude: number;
    longitude: number;
}

export interface OsrmLegStep {
    distanceMeters: number;
    durationSeconds: number;
    text: string;
}

export interface RouteLeg {
    position: number;
    distanceMeters: number;
    durationSeconds: number;
    geometry: [number, number][];
    steps: OsrmLegStep[];
}

/**
 * Zona horaria de la operación. Vercel ejecuta en UTC: sin esto, a partir de
 * las 20:00 en Bolivia "hoy" sería el día siguiente y las horas saldrían +4 h.
 */
export const APP_TIME_ZONE = 'America/La_Paz';

/** Fecha actual (YYYY-MM-DD) en la zona horaria de la operación. */
export const todayIso = (now: Date = new Date()): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** true si el valor es una fecha real con formato YYYY-MM-DD. */
export const isIsoDate = (value: unknown): value is string => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

/** Hora local de la operación, p. ej. "14:05". */
export const formatTime = (value: Date | string | number): string =>
    new Date(value).toLocaleTimeString('es-BO', { timeZone: APP_TIME_ZONE, hour: '2-digit', minute: '2-digit' });

/** Fecha y hora local de la operación. */
export const formatDateTime = (value: Date | string | number): string =>
    new Date(value).toLocaleString('es-BO', { timeZone: APP_TIME_ZONE });

/** Hora Bolivia (UTC-4, sin horario de verano) de una marca de tiempo UTC. */
export const horaBolivia = (at: Date) => (at.getUTCHours() - 4 + 24) % 24;

/**
 * Agregación pura del ritmo de entregas: el día consultado por hora y el
 * promedio por hora de los demás días operados (los que tuvieron al menos una
 * entrega). Exportada para pruebas; la consulta SQL queda en deliveryRhythm.
 */
export function aggregateRhythm(rows: { at: Date | null; date: string }[], date: string): { dia: number[]; tipico: number[] } {
    const dia = new Array<number>(24).fill(0);
    const porDia = new Map<string, number[]>();
    for (const row of rows) {
        if (!row.at) continue;
        const hora = horaBolivia(row.at);
        if (row.date === date) {
            dia[hora] += 1;
        } else {
            const arr = porDia.get(row.date) ?? new Array<number>(24).fill(0);
            arr[hora] += 1;
            porDia.set(row.date, arr);
        }
    }

    const tipico = new Array<number>(24).fill(0);
    const diasOperados = porDia.size;
    if (diasOperados > 0) {
        for (const arr of porDia.values()) {
            for (let h = 0; h < 24; h += 1) tipico[h] += arr[h];
        }
        for (let h = 0; h < 24; h += 1) tipico[h] /= diasOperados;
    }
    return { dia, tipico };
}
