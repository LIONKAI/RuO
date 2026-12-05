import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { companies } from '@/db/schema';
import { detectarAtascos } from '@/lib/atascos';
import { resolveFeatures } from '@/lib/features';

/**
 * GET /api/cron/atascos — Vercel Cron cada 15 min en horario de reparto.
 * Respaldo de la detección en caliente de /api/avisos: genera el aviso y el
 * push aunque nadie tenga la app abierta. Protegido con CRON_SECRET.
 */
export async function GET(request: Request) {
    const secret = process.env.CRON_SECRET;
    if (!secret) return Response.json({ ok: false, error: 'CRON_SECRET no configurado.' }, { status: 503 });
    if (request.headers.get('authorization') !== `Bearer ${secret}`) {
        return Response.json({ ok: false, error: 'No autorizado.' }, { status: 401 });
    }

    const active = await db.select({ id: companies.id, features: companies.features }).from(companies).where(eq(companies.active, true));
    let avisos = 0;
    for (const company of active) {
        try {
            avisos += await detectarAtascos(company.id, resolveFeatures(company.features).liveGps);
        } catch (error) {
            console.error(`[cron/atascos] empresa ${company.id}`, error);
        }
    }
    return Response.json({ ok: true, avisos });
}
