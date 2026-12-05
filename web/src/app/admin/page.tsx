import { connection } from "next/server";
import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { destinations, profiles, vehicles, workdays } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { RouteMap } from "@/components/MapLoader";
import { LiveFleetMap } from "@/components/LiveFleetMap";
import { VehicleAvatar } from "@/components/VehicleAvatar";
import { DestinationStatus, fleetStateOf, isIsoDate, todayIso } from "@/lib/domain";

export const instant = false;

export default async function AdminDashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    // Render por request: la página usa la fecha/hora actual (hoy en Bolivia, ETA).
    await connection();
    const { user, companyId } = await requireAdmin();

    const sp = await searchParams;
    const date = isIsoDate(sp.fecha) ? sp.fecha : todayIso();
    const esHoy = date === todayIso();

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
        return { v, driver, day, dests, done, failed, pending, state };
    });

    return (
        <AppShell user={user} section="admin">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="eyebrow text-ruo-600">Panel · {date}</p>
                    <h1 className="font-display text-3xl font-extrabold uppercase">Centro de operaciones</h1>
                </div>
                <form className="flex flex-wrap items-end gap-2">
                    <div>
                        <label className="label">Consultar otro día</label>
                        <input type="date" name="fecha" defaultValue={date} className="input py-1.5" />
                    </div>
                    <button className="btn btn-secondary py-1.5">Ver</button>
                </form>
            </div>

            {sp.ok && <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">{sp.ok}</p>}
            {sp.error && <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{sp.error}</p>}

            {/* Pulso del día en una línea */}
            <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
                <span><b className="text-done">{totals.activos}</b> en ruta</span>
                <span><b className={totals.detenidos > 0 ? "text-alert" : ""}>{totals.detenidos}</b> detenidos</span>
                <span><b className="text-ruo-600">{totals.entregados}/{totals.total}</b> entregados</span>
                <span className="hidden sm:inline text-neutral-400">· toca un vehículo para ver su ruta en vivo</span>
            </div>

            {/* Tarjetas cuadradas de la flota */}
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {cards.map(({ v, driver, day, dests, done, failed, pending, state }) => (
                    <Link
                        key={v.id}
                        href={`/admin/flota/${v.id}?fecha=${date}`}
                        className={`corners fleet-card group flex flex-col items-center border border-neutral-200 bg-white p-4 text-center ${
                            state === "activo" ? "fleet-active" : state === "detenido" ? "fleet-stalled" : "fleet-idle"
                        }`}
                    >
                        <span className={`mb-2 flex size-14 items-center justify-center rounded-2xl transition-colors ${
                            state === "activo" ? "bg-done-50 text-done" : state === "detenido" ? "bg-alert-50 text-alert" : "bg-neutral-100 text-neutral-400"
                        }`}>
                            <VehicleAvatar type={v.type} size={32} />
                        </span>
                        <p className="w-full truncate font-display text-sm font-bold uppercase">{v.name}</p>
                        <p className="w-full truncate text-[11px] text-neutral-500">
                            {v.plate}{driver ? ` · ${driver.name}` : ""}
                        </p>
                        {dests.length > 0 ? (
                            <>
                                <p className="mt-1.5 text-[11px] font-semibold text-neutral-600">
                                    {done}/{dests.length} entregas{failed > 0 ? ` · ${failed} fallo${failed > 1 ? "s" : ""}` : ""}
                                </p>
                                <span className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                                    <span
                                        className={`block h-full rounded-full transition-all duration-500 ${failed > 0 && pending === 0 ? "bg-alert" : "bg-gradient-to-r from-ruo-500 to-ruo-400"}`}
                                        style={{ width: `${(done / dests.length) * 100}%` }}
                                    />
                                </span>
                            </>
                        ) : (
                            <p className="mt-1.5 text-[11px] text-neutral-400">{day ? "Sin paradas" : "Sin jornada"}</p>
                        )}
                        <span className={`mt-2 tag ${state === "activo" ? "tag-done" : state === "detenido" ? "tag-alert" : "tag-outline"}`}>
                            {state === "activo" ? "● En ruta" : state === "detenido" ? "● Detenido" : "Inactivo"}
                        </span>
                    </Link>
                ))}
                {fleet.length === 0 && (
                    <div className="corners col-span-full border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
                        Sin vehículos aún. <Link href="/admin/vehiculos" className="text-ruo-600 underline">Crea el primero →</Link>
                    </div>
                )}
            </div>

            {/* Mapa general en vivo: todas las posiciones + geometría del día */}
            {feat.liveGps
                ? <LiveFleetMap geometry={geometries.length ? geometries : null} height={380} mobileHeight={260} />
                : <RouteMap stops={[]} geometry={geometries.length ? geometries : null} height={380} mobileHeight={260} />}
        </AppShell>
    );
}
