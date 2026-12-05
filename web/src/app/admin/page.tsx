import { connection } from "next/server";
import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { destinations, profiles, vehicles, workdays } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { RouteMap } from "@/components/MapLoader";
import { LiveFleetMap } from "@/components/LiveFleetMap";
import { FleetCard } from "@/components/FleetCard";
import { JornadaChart } from "@/components/JornadaChart";
import { AutoRefresh, MonitorClock } from "@/components/AutoRefresh";
import { Tip } from "@/components/Tip";
import { deliveryRhythm } from "@/lib/queries";
import { DestinationStatus, fleetStateOf, isIsoDate, todayIso } from "@/lib/domain";

export const instant = false;

export default async function AdminDashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    // Render por request: la página usa la fecha/hora actual (hoy en Bolivia, ETA).
    await connection();
    const { user, companyId } = await requireAdmin();

    const sp = await searchParams;
    const date = isIsoDate(sp.fecha) ? sp.fecha : todayIso();
    const esHoy = date === todayIso();
    const monitor = sp.monitor === "1";

    const fleet = await db.select({ v: vehicles, driver: profiles })
        .from(vehicles)
        .leftJoin(profiles, eq(vehicles.driverId, profiles.id))
        .where(eq(vehicles.companyId, companyId))
        .orderBy(vehicles.id);
    const days = await db.select().from(workdays).where(and(eq(workdays.date, date), eq(workdays.companyId, companyId)));
    const allDests = days.length
        ? await db.select().from(destinations).where(sql`${destinations.workdayId} in (${sql.join(days.map((d) => sql`${d.id}`), sql`, `)})`).orderBy(destinations.position)
        : [];

    const feat = user.features;
    const geometries = allDests.flatMap((d) => (d.legGeometry as [number, number][] | null) ?? []);
    const rhythm = await deliveryRhythm(companyId, date);

    const totals = { activos: 0, detenidos: 0, entregados: 0, total: 0 };
    const cards = fleet.map(({ v, driver }) => {
        const day = days.find((d) => d.vehicleId === v.id);
        const dests = allDests.filter((d) => d.workdayId === day?.id);
        const done = dests.filter((d) => d.status === DestinationStatus.Completed).length;
        const failed = dests.filter((d) => d.status === DestinationStatus.Failed).length;
        const pending = dests.length - done - failed;
        const state = fleetStateOf(day, pending > 0, esHoy, feat.liveGps);
        if (state === "activo") totals.activos += 1;
        if (state === "detenido") totals.detenidos += 1;
        totals.entregados += done;
        totals.total += dests.length;
        return {
            v, day,
            card: {
                id: v.id,
                name: v.name,
                plate: v.plate,
                type: v.type,
                driverName: driver?.name ?? null,
                driverPhone: driver?.phone ?? null,
                state,
                done,
                failed,
                pending,
                total: dests.length,
                hasDay: day != null,
            },
        };
    });

    const otherVehicles = fleet.map(({ v }) => ({ id: v.id, name: v.name }));

    const grid = (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {cards.map(({ v, card }) => (
                <FleetCard
                    key={v.id}
                    v={card}
                    date={date}
                    otherVehicles={otherVehicles.filter((ov) => ov.id !== v.id)}
                    canReassign={feat.reassignment}
                />
            ))}
            {fleet.length === 0 && (
                <div className="corners col-span-full border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
                    Sin vehículos aún. <Link href="/admin/vehiculos" className="text-ruo-600 underline">Crea el primero →</Link>
                </div>
            )}
        </div>
    );

    const mapa = feat.liveGps
        ? <LiveFleetMap geometry={geometries.length ? geometries : null} height={monitor ? 520 : 380} mobileHeight={monitor ? 340 : 260} />
        : <RouteMap stops={[]} geometry={geometries.length ? geometries : null} height={monitor ? 520 : 380} mobileHeight={monitor ? 340 : 260} />;

    // Modo monitoreo: pantalla de oficina sin navegación, oscura, con auto-refresh.
    if (monitor) {
        return (
            <div className="min-h-dvh bg-onyx-950 px-4 py-4 sm:px-6">
                <AutoRefresh intervalMs={30_000} />
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <span className="flex size-9 items-center justify-center rounded-xl bg-ruo-500 font-display text-lg font-extrabold text-white">O</span>
                        <div>
                            <p className="font-display text-lg font-extrabold uppercase leading-tight text-white">Centro de operaciones</p>
                            <p className="text-[11px] text-neutral-400">{date} · actualiza cada 30s</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-3 text-xs text-neutral-300">
                            <span><b className="text-done-300">{totals.activos}</b> en ruta</span>
                            <span><b className={totals.detenidos > 0 ? "text-alert-300" : ""}>{totals.detenidos}</b> detenidos</span>
                            <span><b className="text-ruo-300">{totals.entregados}/{totals.total}</b> entregados</span>
                        </div>
                        <MonitorClock />
                        <Link href={`/admin?fecha=${date}`} className="text-xs text-neutral-500 underline hover:text-neutral-300">salir</Link>
                    </div>
                </div>
                {grid}
                {mapa}
            </div>
        );
    }

    return (
        <AppShell user={user} section="admin">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="eyebrow text-ruo-600">Panel · {date}</p>
                    <h1 className="font-display text-3xl font-extrabold uppercase">Centro de operaciones<Tip align="left" text="Verde: en ruta con señal · Rojo: tiene entregas pendientes pero no avanza · Gris: sin operar. Toca una tarjeta para ver su ruta en vivo; mantén presionado para acciones rápidas (llamar al chofer, reasignar)." /></h1>
                </div>
                <div className="flex items-end gap-2">
                    <form className="flex flex-wrap items-end gap-2">
                        <div>
                            <label className="label">Consultar otro día</label>
                            <input type="date" name="fecha" defaultValue={date} className="input py-1.5" />
                        </div>
                        <button className="btn btn-secondary py-1.5">Ver</button>
                    </form>
                    <Link
                        href={`/admin?fecha=${date}&monitor=1`}
                        target="_blank"
                        title="Abrir modo monitoreo en una pantalla aparte"
                        className="btn btn-ghost flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-neutral-500"
                    >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="2.5" y="4" width="19" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
                        Monitor
                    </Link>
                </div>
            </div>

            {sp.ok && <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">{sp.ok}</p>}
            {sp.error && <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{sp.error}</p>}

            {/* Pulso del día en una línea */}
            <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
                <span><b className="text-done">{totals.activos}</b> en ruta</span>
                <span><b className={totals.detenidos > 0 ? "text-alert" : ""}>{totals.detenidos}</b> detenidos</span>
                <span><b className="text-ruo-600">{totals.entregados}/{totals.total}</b> entregados</span>
            </div>

            <JornadaChart dia={rhythm.dia} tipico={rhythm.tipico} horaActual={rhythm.horaActual} />

            {grid}
            {mapa}
        </AppShell>
    );
}
