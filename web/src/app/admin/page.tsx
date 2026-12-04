import { connection } from "next/server";
import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { destinations, vehicles, workdays } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { RouteMap } from "@/components/MapLoader";
import { LiveFleetMap } from "@/components/LiveFleetMap";
import { optimizeRoute, assignDestination } from "./actions";
import { DestinationStatus, WorkdayStatus, formatTime, isIsoDate, todayIso, workdayStatusLabel } from "@/lib/domain";

export const instant = false;

export default async function AdminDashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    // Render por request: la página usa la fecha/hora actual (hoy en Bolivia, ETA).
    await connection();
    const { user, companyId } = await requireAdmin();

    const sp = await searchParams;
    const date = isIsoDate(sp.fecha) ? sp.fecha : todayIso();

    const fleet = await db.select().from(vehicles).where(eq(vehicles.companyId, companyId)).orderBy(vehicles.id);
    const days = await db.select().from(workdays).where(and(eq(workdays.date, date), eq(workdays.companyId, companyId)));
    const allDests = days.length
        ? await db.select().from(destinations).where(sql`${destinations.workdayId} in (${sql.join(days.map((d) => sql`${d.id}`), sql`, `)})`).orderBy(destinations.position)
        : [];

    const feat = user.features;
    const geometries = allDests.flatMap((d) => (d.legGeometry as [number, number][] | null) ?? []);

    return (
        <AppShell user={user} section="admin">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="eyebrow text-ruo-600">Flota · {date}</p>
                    <h1 className="font-display text-3xl font-extrabold uppercase">Panel del día</h1>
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

            <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
                <div className="flex flex-col gap-4">
                    {fleet.map((vehicle) => {
                        const day = days.find((d) => d.vehicleId === vehicle.id);
                        const dests = allDests.filter((d) => d.workdayId === day?.id);
                        const done = dests.filter((d) => d.status === DestinationStatus.Completed).length;
                        const failed = dests.filter((d) => d.status === DestinationStatus.Failed).length;
                        const pendingDests = dests.filter((d) => d.status === DestinationStatus.Pending).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
                        const otherVehicles = fleet.filter((v) => v.id !== vehicle.id);
                        return (
                            <div key={vehicle.id} className="corners border border-neutral-200 bg-white p-5">
                                <div className="mb-3 flex items-center justify-between">
                                    <div>
                                        <h2 className="font-display text-lg font-bold uppercase">{vehicle.name}</h2>
                                        <p className="text-xs text-neutral-500">{vehicle.plate}{vehicle.depotAddress ? ` · ⌂ ${vehicle.depotAddress}` : ""}</p>
                                    </div>
                                    <span className={`tag ${day?.status === WorkdayStatus.InProgress ? "tag-accent" : day?.status === WorkdayStatus.Completed ? "tag-done" : "tag-outline"}`}>
                                        {day ? workdayStatusLabel[day.status as WorkdayStatus] : "Sin jornada"}
                                    </span>
                                </div>
                                {dests.length > 0 && (
                                    <div className="mb-3">
                                        <div className="mb-1 flex justify-between text-xs"><span>{done}/{dests.length} entregados{failed ? ` · ${failed} fallidos` : ""}</span><span>{Math.round((done / dests.length) * 100)}%</span></div>
                                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-ruo-500 to-ruo-400 transition-all duration-500" style={{ width: `${(done / dests.length) * 100}%` }} /></div>
                                    </div>
                                )}
                                {feat.liveGps && day?.lastLatitude != null && (
                                    <p className="text-xs text-neutral-500">Última posición: {day.lastPositionAt ? formatTime(day.lastPositionAt) : "—"}</p>
                                )}
                                {day && dests.some((d) => d.status === DestinationStatus.Pending) && (
                                    <form action={optimizeRoute} className="mt-3">
                                        <input type="hidden" name="workday_id" value={day.id} />
                                        <input type="hidden" name="date" value={date} />
                                        <button className="btn btn-secondary py-1 text-xs">Reoptimizar ruta</button>
                                    </form>
                                )}
                                {feat.reassignment && pendingDests.length > 0 && otherVehicles.length > 0 && (
                                    <details className="mt-3">
                                        <summary className="cursor-pointer text-xs font-semibold text-neutral-500 select-none">
                                            ⇄ Reasignar paradas ({pendingDests.length} pendientes)
                                        </summary>
                                        <div className="mt-2 flex flex-col gap-1.5">
                                            {pendingDests.map((d) => (
                                                <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border border-neutral-100 px-2 py-1.5">
                                                    <p className="min-w-0 flex-1 truncate text-xs"><span className="font-semibold">{d.position}.</span> {d.reference}</p>
                                                    <form action={assignDestination} className="flex items-center gap-1">
                                                        <input type="hidden" name="id" value={d.id} />
                                                        <input type="hidden" name="date" value={date} />
                                                        <input type="hidden" name="origin" value="flota" />
                                                        <select name="vehicle_id" required className="input max-w-28 px-1.5 py-0.5 text-xs" defaultValue="">
                                                            <option value="" disabled>Mover a…</option>
                                                            {otherVehicles.map((v) => (
                                                                <option key={v.id} value={v.id}>{v.name}</option>
                                                            ))}
                                                        </select>
                                                        <button className="btn btn-ghost px-2 py-0.5 text-xs text-ruo-600" title="Mover a ese vehículo">⇄</button>
                                                    </form>
                                                </div>
                                            ))}
                                        </div>
                                    </details>
                                )}
                            </div>
                        );
                    })}
                    {fleet.length === 0 && (
                        <div className="corners border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
                            Sin vehículos aún. <Link href="/admin/vehiculos" className="text-ruo-600 underline">Crea el primero →</Link>
                        </div>
                    )}
                </div>
                {/* Mapa sticky: queda visible mientras se recorre la flota */}
                <div className="self-start lg:sticky lg:top-20">
                    {feat.liveGps
                        ? <LiveFleetMap geometry={geometries.length ? geometries : null} height={520} mobileHeight={300} />
                        : <RouteMap stops={[]} geometry={geometries.length ? geometries : null} height={520} mobileHeight={300} />}
                </div>
            </div>
        </AppShell>
    );
}
