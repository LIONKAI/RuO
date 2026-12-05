import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { companies } from '@/db/schema';
import { detectarAtascos } from '@/lib/atascos';
import { resolveFeatures } from '@/lib/features';

/**
 * GET /api/cron/atascos — respaldo de la detección en caliente de /api/avisos.
 * NO está en vercel.json: el plan Hobby solo admite crons diarios y una entrada
 * de cada-15-min invalida el deploy completo. Al pasar a plan Pro basta agregar
 * una entrada de cron con schedule cada 15 minutos entre 13 y 23 UTC.
 * Mientras tanto la campana detecta atascos en caliente cada vez que la consultan.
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
