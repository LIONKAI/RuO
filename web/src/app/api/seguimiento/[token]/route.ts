import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { destinations, notifications, workdays } from '@/db/schema';
import { destinationByToken, destinationsOf, etaFor } from '@/lib/queries';
import { DestinationStatus, WorkdayStatus } from '@/lib/domain';
import { pushToAdmins } from '@/lib/push';

/**
 * GET /api/seguimiento/{token} — estado en vivo para la página pública de
 * seguimiento (polling cada ~12s). El token UUID es la autorización: quien
 * tiene el link ve solo ese pedido.
 * POST — acciones del cliente final: responder disponibilidad o calificar.
 */

function json(data: unknown, status = 200) {
    return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function liveState(token: string) {
    const dest = await destinationByToken(token);
    if (!dest) return null;

    const [workday] = dest.workdayId ? await db.select().from(workdays).where(eq(workdays.id, dest.workdayId)) : [];
    const route = workday ? await destinationsOf(workday.id) : [];
    const pending = dest.status === DestinationStatus.Pending;
    const paradasAntes = pending && workday
        ? route.filter((d) => d.status === DestinationStatus.Pending && (d.position ?? 0) < (dest.position ?? 0)).length
        : null;
    const etaMs = pending && workday?.status === WorkdayStatus.InProgress ? etaFor(route, dest) : null;
    const enRuta = workday?.status === WorkdayStatus.InProgress;

    return {
        dest,
        state: {
            estado: dest.status,
            enRuta: enRuta ?? false,
            paradasAntes,
            etaMinutos: etaMs ? Math.max(0, Math.round((etaMs - Date.now()) / 60000)) : null,
            posicion: enRuta && workday?.lastLatitude != null
                ? { lat: workday.lastLatitude, lng: workday.lastLongitude!, at: workday.lastPositionAt?.toISOString() ?? null }
                : null,
            customerResponse: dest.customerResponse,
            rating: dest.rating,
        },
    };
}

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
    const { token } = await params;
    const result = await liveState(token);
    if (!result) return json({ ok: false, error: 'No encontrado' }, 404);
    return json({ ok: true, ...result.state });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
    const { token } = await params;
    const result = await liveState(token);
    if (!result) return json({ ok: false, error: 'No encontrado' }, 404);
    const { dest } = result;

    let payload: { action?: string; response?: string; stars?: number; comment?: string };
    try {
        payload = await request.json();
    } catch {
        return json({ ok: false, error: 'Cuerpo inválido' }, 400);
    }

    if (payload.action === 'responder') {
        if (dest.status !== DestinationStatus.Pending) return json({ ok: false, error: 'El pedido ya fue cerrado' }, 409);
        const response = payload.response === 'en_casa' ? 'en_casa' : payload.response === 'no_puede' ? 'no_puede' : null;
        if (!response) return json({ ok: false, error: 'Respuesta inválida' }, 400);

        await db.update(destinations).set({ customerResponse: response, customerResponseAt: new Date(), updatedAt: new Date() })
            .where(eq(destinations.id, dest.id));

        const label = response === 'en_casa' ? 'confirmó que está en casa' : 'avisa que NO puede recibir';
        try {
            await db.insert(notifications).values({
                companyId: dest.companyId,
                type: 'cliente_respuesta',
                title: `Cliente ${label}`,
                body: dest.reference,
                url: dest.workdayId ? '/admin' : '/admin/pedidos',
            });
            await pushToAdmins(dest.companyId, {
                title: response === 'en_casa' ? '✓ Cliente en casa' : '⚠ Cliente no puede recibir',
                body: dest.reference,
                url: '/admin',
                tag: `ruo-respuesta-${dest.id}`,
            });
        } catch { /* aviso silencioso */ }

        return json({ ok: true, response });
    }

    if (payload.action === 'calificar') {
        if (dest.status !== DestinationStatus.Completed) return json({ ok: false, error: 'El pedido aún no se entrega' }, 409);
        if (dest.rating != null) return json({ ok: false, error: 'Ya calificaste esta entrega' }, 409);
        const stars = Math.round(Number(payload.stars));
        if (!Number.isFinite(stars) || stars < 1 || stars > 5) return json({ ok: false, error: 'Calificación inválida' }, 400);
        const comment = String(payload.comment ?? '').trim().slice(0, 500) || null;

        await db.update(destinations).set({ rating: stars, ratingComment: comment, ratedAt: new Date(), updatedAt: new Date() })
            .where(eq(destinations.id, dest.id));

        try {
            await db.insert(notifications).values({
                companyId: dest.companyId,
                type: 'calificacion',
                title: `Calificación ${stars}/5`,
                body: `${dest.reference}${comment ? ` · “${comment}”` : ''}`,
                url: `/admin/entregas/${dest.id}`,
            });
        } catch { /* aviso silencioso */ }

        return json({ ok: true, stars });
    }

    return json({ ok: false, error: 'Acción inválida' }, 400);
}
