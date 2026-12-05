import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { notifications } from '@/db/schema';
import { currentUser } from '@/lib/supabase';
import { UserRole } from '@/lib/domain';
import { detectarAtascos } from '@/lib/atascos';

/**
 * GET /api/avisos — centro de avisos del admin: contador de no leídos y los
 * más recientes. POST — marca como leídos (todos o una lista de ids).
 * La campana del AppShell hace polling cada 30s.
 */
export async function GET() {
    const user = await currentUser();
    if (!user || user.role !== UserRole.Admin || !user.companyId) {
        return Response.json({ ok: false }, { status: 401 });
    }

    // Detección en caliente de atascos: la campana ya hace polling, así los avisos
    // proactivos llegan aunque el cron de Vercel no corra en el plan actual.
    try {
        await detectarAtascos(user.companyId, user.features.liveGps);
    } catch (error) {
        console.error('[avisos/atascos]', error);
    }

    const rows = await db.select().from(notifications)
        .where(eq(notifications.companyId, user.companyId))
        .orderBy(desc(notifications.createdAt))
        .limit(20);

    const [count] = await db.select({ n: sql<number>`count(*)` }).from(notifications)
        .where(and(eq(notifications.companyId, user.companyId), eq(notifications.read, false)));

    return Response.json({
        ok: true,
        noLeidos: Number(count.n),
        avisos: rows.map((r) => ({
            id: r.id,
            type: r.type,
            title: r.title,
            body: r.body,
            url: r.url,
            read: r.read,
            at: r.createdAt.toISOString(),
        })),
    }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
    const user = await currentUser();
    if (!user || user.role !== UserRole.Admin || !user.companyId) {
        return Response.json({ ok: false }, { status: 401 });
    }

    let ids: number[] | null = null;
    try {
        const body = await request.json();
        if (Array.isArray(body?.ids)) ids = body.ids.map(Number).filter(Number.isFinite);
    } catch { /* sin body = marcar todos */ }

    await db.update(notifications).set({ read: true })
        .where(and(
            eq(notifications.companyId, user.companyId),
            eq(notifications.read, false),
            ...(ids?.length ? [sql`${notifications.id} in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`] : []),
        ));

    return Response.json({ ok: true });
}
