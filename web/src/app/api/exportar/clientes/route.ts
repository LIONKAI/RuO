import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { customers } from '@/db/schema';
import { currentUser } from '@/lib/supabase';
import { UserRole } from '@/lib/domain';

/** Escape CSV estándar: comillas dobladas y envoltura cuando hace falta. */
function csvCell(value: string | number | null | undefined): string {
    const s = value == null ? '' : String(value);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/**
 * GET /api/exportar/clientes — descarga CSV con los clientes de la empresa.
 * Punto de partida para respaldos o migraciones; solo admin.
 */
export async function GET() {
    const user = await currentUser();
    if (!user || user.role !== UserRole.Admin || !user.companyId) {
        return new Response('No autorizado', { status: 401 });
    }

    const rows = await db.select().from(customers).where(eq(customers.companyId, user.companyId)).orderBy(customers.name);

    const header = 'nombre;telefono;direccion;latitud;longitud;unidades_carga;monto_habitual;ventana_inicio;ventana_fin;dias;activo;notas';
    const lines = rows.map((c) => [
        c.name,
        c.phone,
        c.address,
        c.latitude,
        c.longitude,
        c.demandUnits,
        c.amountToCollect,
        c.windowStart,
        c.windowEnd,
        (c.weekdays ?? []).map((d) => DIAS[d] ?? d).join('|'),
        c.active ? 'si' : 'no',
        c.notes,
    ].map(csvCell).join(';'));

    // BOM para que Excel respete las tildes; punto y coma porque Excel en español separa con ;
    const csv = '﻿' + [header, ...lines].join('\r\n');
    const fecha = new Date().toISOString().slice(0, 10);

    return new Response(csv, {
        headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="clientes-${fecha}.csv"`,
            'Cache-Control': 'no-store',
        },
    });
}
