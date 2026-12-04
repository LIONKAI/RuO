import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { companies } from '@/db/schema';
import { generateRecurringFor } from '@/lib/customers';
import { resolveFeatures } from '@/lib/features';
import { todayIso } from '@/lib/domain';

/**
 * GET /api/cron/recurrentes — Vercel Cron diario (05:30 en Bolivia).
 * Genera en el pool de HOY los pedidos de los clientes recurrentes cuyo día
 * de reparto coincide, para todas las empresas activas. Así el admin abre la
 * app en la mañana y el reparto fijo ya está cargado: solo falta repartirlo.
 * Protegido con CRON_SECRET: Vercel lo envía como Bearer automáticamente.
 */
export async function GET(request: Request) {
    const secret = process.env.CRON_SECRET;
    if (!secret) return Response.json({ ok: false, error: 'CRON_SECRET no configurado.' }, { status: 503 });
    if (request.headers.get('authorization') !== `Bearer ${secret}`) {
        return Response.json({ ok: false, error: 'No autorizado.' }, { status: 401 });
    }

    const today = todayIso();
    const active = await db.select({ id: companies.id, name: companies.name, features: companies.features }).from(companies).where(eq(companies.active, true));

    let created = 0;
    const errors: string[] = [];
    for (const company of active) {
        // Empresas con recurrencia apagada no generan pedidos.
        if (!resolveFeatures(company.features).recurring) continue;
        try {
            created += await generateRecurringFor(today, company.id);
        } catch (error) {
            console.error(`[cron/recurrentes] empresa ${company.id}`, error);
            errors.push(company.name);
        }
    }

    return Response.json({ ok: errors.length === 0, fecha: today, empresas: active.length, generados: created, errores: errors });
}
