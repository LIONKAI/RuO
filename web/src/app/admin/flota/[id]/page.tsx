import { connection } from "next/server";
import { Tip } from "@/components/Tip";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { destinations, profiles, vehicles, workdays } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { RouteMap } from "@/components/MapLoader";
import { LiveFleetMap } from "@/components/LiveFleetMap";
import { VehicleAvatar } from "@/components/VehicleAvatar";
import { optimizeRoute, assignDestination } from "../../actions";
import { DestinationStatus, WorkdayStatus, formatTime, isIsoDate, todayIso, workdayStatusLabel, vehicleTypes } from "@/lib/domain";

export const instant = false;

/**
 * Detalle operativo del vehículo para un día: mapa en vivo con su ruta,
 * paradas en orden, métricas y controles (reoptimizar, reasignar).
 */
export default async function FlotaDetallePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
    await connection();
    const { user, companyId } = await requireAdmin();
    const { id } = await params;
    const vehicleId = Number(id);
    if (!Number.isFinite(vehicleId)) notFound();

    const sp = await searchParams;
    const date = isIsoDate(sp.fecha) ? sp.fecha : todayIso();

    const [row] = await db.select({ v: vehicles, driver: profiles })
        .from(vehicles)
        .leftJoin(profiles, eq(vehicles.driverId, profiles.id))
        .where(and(eq(vehicles.id, vehicleId), eq(vehicles.companyId, companyId)));
    if (!row) notFound();
    const { v, driver } = row;

    const [day] = await db.select().from(workdays)
        .where(and(eq(workdays.vehicleId, vehicleId), eq(workdays.date, date), eq(workdays.companyId, companyId)));
    const dests = day
        ? await db.select().from(destinations).where(eq(destinations.workdayId, day.id)).orderBy(destinations.position)
        : [];

    const otherVehicles = (await db.select().from(vehicles).where(eq(vehicles.companyId, companyId)).orderBy(vehicles.id))
        .filter((ov) => ov.id !== vehicleId);

    const done = dests.filter((d) => d.status === DestinationStatus.Completed).length;
    const failed = dests.filter((d) => d.status === DestinationStatus.Failed).length;
    const pendingDests = dests.filter((d) => d.status === DestinationStatus.Pending);
    const cobrado = dests.reduce((sum, d) => sum + (d.collectionStatus === "collected" ? Number(d.amountToCollect ?? 0) : 0), 0);
    const geometry = dests.flatMap((d) => (d.legGeometry as [number, number][] | null) ?? []);
    const stops = [
        ...(v.depotLatitude != null ? [{ latitude: v.depotLatitude, longitude: v.depotLongitude!, status: "depot" as const }] : []),
        ...pendingDests.map((d) => ({ latitude: d.latitude, longitude: d.longitude, status: "pending" as const, label: `${d.position}. ${d.reference}` })),
    ];
    const feat = user.features;

    return (
        <AppShell user={user} section="admin">
            <div className="mb-5">
                <Link href={`/admin?fecha=${date}`} className="text-xs font-semibold text-ruo-600 hover:underline">← Panel</Link>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <span className="flex size-12 items-center justify-center rounded-2xl bg-ruo-50 text-ruo-600">
                            <VehicleAvatar type={v.type} size={28} />
                        </span>
                        <div>
                            <h1 className="font-display text-2xl font-extrabold uppercase">{v.name}</h1>
                            <p className="text-xs text-neutral-500">
                                {v.plate} · {vehicleTypes[v.type] ?? v.type}{driver ? ` · ${driver.name}` : " · sin chofer"} · {date}
                            </p>
                        </div>
                    </div>
                    <span className={`tag ${day?.status === WorkdayStatus.InProgress ? "tag-accent" : day?.status === WorkdayStatus.Completed ? "tag-done" : "tag-outline"}`}>
                        {day ? workdayStatusLabel[day.status as WorkdayStatus] : "Sin jornada"}
                    </span>
                </div>
            </div>

            {/* Métricas del día */}
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                    ["Progreso", `${done}/${dests.length}`],
                    ["Fallidos", String(failed)],
                    ["Kilómetros", day?.totalKm ? `${day.totalKm} km` : "—"],
                    ...(feat.collections ? [["Cobrado", `Bs ${cobrado.toFixed(2)}`]] : []),
                ].map(([label, value]) => (
                    <div key={label} className="corners border border-neutral-200 bg-white p-3.5">
                        <p className="eyebrow mb-0.5">{label}</p>
                        <p className={`font-display text-xl font-extrabold ${label === "Fallidos" && failed > 0 ? "text-alert" : ""}`}>{value}</p>
                    </div>
                ))}
            </div>

            {/* Mapa en vivo: ruta del día + posición de este vehículo */}
            <div className="mb-4">
                {feat.liveGps
                    ? <LiveFleetMap geometry={geometry.length ? geometry : null} focusId={vehicleId} height={420} mobileHeight={280} />
                    : <RouteMap stops={stops} geometry={geometry.length ? geometry : null} height={420} mobileHeight={280} />}
                {feat.liveGps && day?.lastLatitude != null && (
                    <p className="mt-1.5 text-xs text-neutral-500">
                        Última posición: {day.lastPositionAt ? formatTime(day.lastPositionAt) : "—"}
                        {v.depotAddress ? ` · base ${v.depotAddress}` : ""}
                    </p>
                )}
            </div>

            {/* Controles operativos */}
            <div className="mb-4 flex flex-wrap gap-2">
                {day && pendingDests.length > 0 && (
                    <form action={optimizeRoute}>
                        <input type="hidden" name="workday_id" value={day.id} />
                        <input type="hidden" name="date" value={date} />
                        <button className="btn btn-secondary px-4 py-2 text-xs">Reoptimizar ruta</button>
                            <Tip align="left" text="Recalcula el orden de las paradas pendientes para minimizar el recorrido, tomando como origen la base del vehículo. Útil después de mover pedidos entre vehículos." />
                    </form>
                )}
                <Link href={`/admin/vehiculos/${v.id}`} className="btn btn-ghost px-4 py-2 text-xs text-ruo-600">Editar vehículo</Link>
            </div>

            {/* Paradas en orden */}
            <div className="corners border border-neutral-200 bg-white p-5">
                <h2 className="mb-3 font-display text-lg font-bold uppercase">Paradas del día ({dests.length})</h2>
                {dests.length === 0 && <p className="text-sm text-neutral-400">Sin paradas asignadas en esta fecha.</p>}
                <div className="flex flex-col gap-1.5">
                    {dests.map((d) => (
                        <div key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-neutral-100 px-3 py-2">
                            <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${d.status === DestinationStatus.Completed ? "bg-done" : d.status === DestinationStatus.Failed ? "bg-alert" : "bg-ruo-500"}`}>
                                {d.position}
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold">{d.reference}</p>
                                <p className="truncate text-xs text-neutral-500">
                                    {d.address}
                                    {d.completedAt ? ` · entregado ${formatTime(d.completedAt)}` : d.failedAt ? ` · falló ${formatTime(d.failedAt)}` : d.windowStart ? ` · ventana ${d.windowStart}–${d.windowEnd ?? ""}` : ""}
                                    {d.customerResponse === "en_casa" ? " · ✓ cliente en casa" : d.customerResponse === "no_puede" ? " · no puede recibir" : ""}
                                </p>
                            </div>
                            {feat.reassignment && d.status === DestinationStatus.Pending && otherVehicles.length > 0 && (
                                <form action={assignDestination} className="flex items-center gap-1">
                                    <input type="hidden" name="id" value={d.id} />
                                    <input type="hidden" name="date" value={date} />
                                    <input type="hidden" name="origin" value="flota" />
                                    <select name="vehicle_id" required className="input max-w-28 px-1.5 py-0.5 text-xs" defaultValue="">
                                        <option value="" disabled>Mover a…</option>
                                        {otherVehicles.map((ov) => (
                                            <option key={ov.id} value={ov.id}>{ov.name}</option>
                                        ))}
                                    </select>
                                    <button className="btn btn-ghost px-2 py-0.5 text-xs text-ruo-600" title="Mover a ese vehículo">⇄</button>
                                </form>
                            )}
                            <Link href={`/admin/entregas/${d.id}`} className="btn btn-ghost px-2 py-1 text-xs text-ruo-600">Ver</Link>
                        </div>
                    ))}
                </div>
            </div>
        </AppShell>
    );
}
