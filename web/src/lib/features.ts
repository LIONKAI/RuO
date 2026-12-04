/**
 * Funciones opcionales por empresa. La empresa las activa/desactiva en
 * /admin/config (Ajustes). `features` jsonb vacío = todo habilitado, así
 * las empresas existentes no pierden nada.
 */
export type FeatureKey =
    | 'collections'   // Cobranza contraentrega (montos, métodos de pago, caja del día)
    | 'evidence'      // Evidencia de entrega (foto + nombre de quien recibe)
    | 'recurring'     // Clientes recurrentes con días de reparto
    | 'reassignment'  // Reasignación manual de paradas entre vehículos
    | 'liveGps'       // Chofer transmite GPS y el admin lo ve en vivo
    | 'timeWindows'   // Ventanas horarias por pedido
    | 'capacity'      // Capacidad de carga por vehículo y demanda por pedido
    | 'whatsapp';     // Webhook de notificaciones automáticas

export const FEATURES: Record<FeatureKey, { label: string; description: string }> = {
    collections: {
        label: 'Cobranza contraentrega',
        description: 'Monto a cobrar por pedido, registro de cobrado/no cobrado y cierre de caja del día.',
    },
    evidence: {
        label: 'Evidencia de entrega',
        description: 'El chofer adjunta foto y nombre de quien recibe al entregar. Si se desactiva, solo confirma.',
    },
    recurring: {
        label: 'Clientes recurrentes',
        description: 'Directorio de clientes frecuentes con días de reparto y generación automática de pedidos.',
    },
    reassignment: {
        label: 'Reasignación manual',
        description: 'Mover paradas entre vehículos en plena jornada y asignar pedidos del pool a mano.',
    },
    liveGps: {
        label: 'GPS en vivo',
        description: 'El chofer transmite su posición y el admin la ve en el mapa de flota en tiempo real.',
    },
    timeWindows: {
        label: 'Ventanas horarias',
        description: 'Rango de entrega "de 10:00 a 12:00" por pedido, visible para el chofer.',
    },
    capacity: {
        label: 'Capacidad de carga',
        description: 'Límite de unidades por vehículo y demanda por pedido; el reparto respeta la capacidad.',
    },
    whatsapp: {
        label: 'Notificaciones WhatsApp',
        description: 'Envía eventos al webhook de n8n cuando un pedido sale en ruta, se entrega o falla.',
    },
};

export type Features = Record<FeatureKey, boolean>;

/** Todo habilitado por defecto; solo un `false` explícito apaga la función. */
export function resolveFeatures(raw: Record<string, boolean> | null | undefined): Features {
    const out = {} as Features;
    for (const key of Object.keys(FEATURES) as FeatureKey[]) out[key] = raw?.[key] !== false;
    return out;
}
