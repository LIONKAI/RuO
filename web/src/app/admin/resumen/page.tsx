import Link from "next/link";
import { connection } from "next/server";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { destinations, profiles, vehicles, workdays } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { DestinationStatus, todayIso, isIsoDate } from "@/lib/domain";

export const instant = false;

function Stat({ label, value, color = "" }: { label: string; value: string | number; color?: string }) {
    return (
        <div className="corners border border-neutral-200 bg-white p-4">
            <p className="eyebrow mb-1">{label}</p>
            <p className={`font-display text-2xl font-extrabold ${color}`}>{value}</p>
        </div>
    );
}

export default async function ResumenPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    // Render por request: la página usa la fecha/hora actual (hoy en Bolivia, ETA).
    await connection();
    const { user, companyId } = await requireAdmin();

    const sp = await searchParams;
    const vista = sp.vista === "reportes" ? "reportes" : "dia";
    const date = isIsoDate(sp.fecha) ? sp.fecha : todayIso();

    return (
        <AppShell user={user} section="admin">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="eyebrow text-ruo-600">Cierre y análisis</p>
                    <h1 className="font-display text-3xl font-extrabold uppercase">Resumen</h1>
                </div>
                <nav className="flex gap-1 rounded-full border border-neutral-200 bg-white/70 p-1">
                    {[["dia", "Por día"], ["reportes", "Reportes"]].map(([v, label]) => (
                        <Link
                            key={v}
                            href={`/admin/resumen?vista=${v}`}
                            aria-current={vista === v ? "page" : undefined}
                            className={`rounded-full px-4 py-1.5 text-sm transition-colors ${vista === v ? "bg-ruo-600 font-semibold text-white shadow" : "text-neutral-500 hover:text-neutral-800"}`}
                        >
                            {label}
                        </Link>
                    ))}
                </nav>
            </div>

            {vista === "dia" ? <VistaDia date={date} companyId={companyId} collections={user.features.collections} /> : <VistaReportes sp={sp} companyId={companyId} collections={user.features.collections} />}
        </AppShell>
    );
}

/* ---------------------------------- Por día ---------------------------------- */

async function VistaDia({ date, companyId, collections }: { date: string; companyId: string; collections: boolean }) {
    const fleet = await db.select().from(vehicles).where(eq(vehicles.companyId, companyId)).orderBy(vehicles.id);
    const days = await db.select().from(workdays).where(and(eq(workdays.date, date), eq(workdays.companyId, companyId)));

    const rows = await Promise.all(days.map(async (day) => {
        const dests = await db.select().from(destinations).where(eq(destinations.workdayId, day.id));
        const vehicle = fleet.find((v) => v.id === day.vehicleId);
        return { day, vehicle, dests };
    }));

    type Dest = (typeof rows)[number]["dests"][number];
    const cobradoDe = (d: Dest) =>
        d.collectionStatus === "collected" ? Number(d.amountToCollect ?? 0) : 0;
    const pendienteCobroDe = (d: Dest) =>
        d.collectionStatus !== "collected" && Number(d.amountToCollect ?? 0) > 0 && d.status !== DestinationStatus.Failed ? Number(d.amountToCollect) : 0;

    // Puntualidad: entregado a tiempo si completedAt (hora Bolivia) ≤ windowEnd.
    const minutosLaPaz = (d: Date) => {
        const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/La_Paz", hour: "2-digit", minute: "2-digit", hour12: false }).format(d).split(":").map(Number);
        return h * 60 + m;
    };
    const minutosVentana = (t: string | null) => {
        const [h, m] = (t ?? "").split(":").map(Number);
        return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
    };
    const conVentana = rows.flatMap((r) => r.dests).filter((d) => d.status === DestinationStatus.Completed && d.completedAt && minutosVentana(d.windowEnd) != null);
    const aTiempo = conVentana.filter((d) => minutosLaPaz(d.completedAt!) <= minutosVentana(d.windowEnd)!).length;

    const metodos = ["efectivo", "qr", "transferencia"] as const;
    const cajaPorMetodo = (dests: Dest[]) => Object.fromEntries(metodos.map((m) => [
        m, dests.filter((d) => d.collectionStatus === "collected" && d.paymentMethod === m).reduce((s, d) => s + Number(d.amountToCollect ?? 0), 0),
    ])) as Record<(typeof metodos)[number], number>;

    const totals = rows.reduce((acc, r) => {
        const caja = cajaPorMetodo(r.dests);
        return {
            km: acc.km + Number(r.day.totalKm ?? 0),
            fuel: acc.fuel + Number(r.day.estimatedFuelLiters ?? 0),
            done: acc.done + r.dests.filter((d) => d.status === DestinationStatus.Completed).length,
            failed: acc.failed + r.dests.filter((d) => d.status === DestinationStatus.Failed).length,
            pending: acc.pending + r.dests.filter((d) => d.status === DestinationStatus.Pending).length,
            cobrado: acc.cobrado + r.dests.reduce((sum, d) => sum + cobradoDe(d), 0),
            porCobrar: acc.porCobrar + r.dests.reduce((sum, d) => sum + pendienteCobroDe(d), 0),
            efectivo: acc.efectivo + caja.efectivo,
            qr: acc.qr + caja.qr,
            transferencia: acc.transferencia + caja.transferencia,
        };
    }, { km: 0, fuel: 0, done: 0, failed: 0, pending: 0, cobrado: 0, porCobrar: 0, efectivo: 0, qr: 0, transferencia: 0 });

    return (
        <>
            <form className="mb-6 flex items-end gap-2">
                <input type="hidden" name="vista" value="dia" />
                <div>
                    <label className="label">Fecha</label>
                    <input type="date" name="fecha" defaultValue={date} className="input py-1.5" />
                </div>
                <button className="btn btn-secondary py-1.5">Ver</button>
            </form>

            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {[
                    ["Entregados", totals.done, "text-done"],
                    ["Fallidos", totals.failed, "text-alert"],
                    ["Pendientes", totals.pending, "text-neutral-500"],
                    ["Kilómetros", `${totals.km.toFixed(1)} km`, "text-ruo-600"],
                    ["Combustible", `${totals.fuel.toFixed(1)} L`, "text-ruo-600"],
                    ...(collections
                        ? [["Cobrado", `Bs ${totals.cobrado.toFixed(2)}`, "text-done"], ["Por cobrar", `Bs ${totals.porCobrar.toFixed(2)}`, "text-alert"]]
                        : []),
                    ...(conVentana.length > 0
                        ? [["A tiempo", `${Math.round((aTiempo / conVentana.length) * 100)}%`, aTiempo / conVentana.length >= 0.85 ? "text-done" : "text-alert"]]
                        : []),
                ].map(([label, value, color]) => (
                    <div key={label as string} className="corners border border-neutral-200 bg-white p-4">
                        <p className="eyebrow mb-1">{label}</p>
                        <p className={`font-display text-2xl font-extrabold ${color}`}>{value}</p>
                    </div>
                ))}
            </div>

            {/* Cierre de caja: cuánto debe entregar cada chofer, por método */}
            {collections && (totals.cobrado > 0 || totals.porCobrar > 0) && (
                <div className="corners mb-6 border border-neutral-200 bg-white p-5">
                    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="font-display text-lg font-bold uppercase">Cierre de caja</h2>
                        <div className="flex flex-wrap gap-3 text-xs">
                            {metodos.map((m) => totals[m] > 0 && (
                                <span key={m} className="text-neutral-500">{m === "qr" ? "QR" : m[0].toUpperCase() + m.slice(1)}: <b className="text-done">Bs {totals[m].toFixed(2)}</b></span>
                            ))}
                        </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                        {rows.map(({ day, vehicle, dests }) => {
                            const caja = cajaPorMetodo(dests);
                            const cobrado = dests.reduce((s, d) => s + cobradoDe(d), 0);
                            const porCobrar = dests.reduce((s, d) => s + pendienteCobroDe(d), 0);
                            if (cobrado === 0 && porCobrar === 0) return null;
                            return (
                                <div key={day.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-neutral-100 px-3 py-2 text-sm">
                                    <span className="min-w-0 flex-1 font-semibold">{vehicle?.name ?? `Vehículo ${day.vehicleId}`}</span>
                                    <span className="text-xs text-neutral-500">
                                        {metodos.filter((m) => caja[m] > 0).map((m) => `${m === "qr" ? "QR" : m}: Bs ${caja[m].toFixed(2)}`).join(" · ")}
                                    </span>
                                    <span className="text-xs font-semibold text-done">entrega Bs {cobrado.toFixed(2)}</span>
                                    {porCobrar > 0 && <span className="text-xs font-semibold text-alert">pendiente Bs {porCobrar.toFixed(2)}</span>}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className="flex flex-col gap-3">
                {rows.map(({ day, vehicle, dests }) => (
                    <div key={day.id} className="corners border border-neutral-200 bg-white p-5">
                        <div className="mb-2 flex justify-between">
                            <p className="font-display text-lg font-bold uppercase">{vehicle?.name ?? `Vehículo ${day.vehicleId}`}</p>
                            <p className="text-sm text-neutral-500">
                                {day.totalKm ? `${day.totalKm} km · ${day.estimatedFuelLiters} L` : "en curso"}
                                {collections && (() => {
                                    const caja = dests.reduce((sum, d) => sum + (d.collectionStatus === "collected" ? Number(d.amountToCollect ?? 0) : 0), 0);
                                    return caja > 0 ? ` · caja Bs ${caja.toFixed(2)}` : "";
                                })()}
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {dests.sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((d) => (
                                <Link key={d.id} href={`/admin/entregas/${d.id}`} title="Ver evidencia" className={`tag transition-shadow hover:shadow-md ${d.status === DestinationStatus.Completed ? "tag-done" : d.status === DestinationStatus.Failed ? "tag-alert" : "tag-outline"}`}>
                                    {d.position} · {d.reference}
                                </Link>
                            ))}
                        </div>
                    </div>
                ))}
                {rows.length === 0 && <div className="corners border border-neutral-200 bg-white p-6 text-sm text-neutral-500">Sin jornadas en esta fecha.</div>}
            </div>
        </>
    );
}

/* --------------------------------- Reportes --------------------------------- */

async function VistaReportes({ sp, companyId, collections }: { sp: Record<string, string>; companyId: string; collections: boolean }) {
    const hoy = todayIso();
    const hasta = isIsoDate(sp.hasta) ? sp.hasta : hoy;
    const desdeDefault = new Date(new Date(hasta + "T12:00:00").getTime() - 29 * 86400000).toISOString().slice(0, 10);
    const desde = isIsoDate(sp.desde) ? sp.desde : desdeDefault;

    // Pedidos de la empresa en el rango, por estado.
    const [totales] = await db.select({
        total: sql<number>`count(*)`,
        completados: sql<number>`count(*) filter (where status = 'completed')`,
        fallidos: sql<number>`count(*) filter (where status = 'failed')`,
        cobrado: sql<string>`coalesce(sum(amount_to_collect) filter (where collection_status = 'collected'), 0)`,
    }).from(destinations)
        .where(and(eq(destinations.companyId, companyId), gte(destinations.serviceDate, desde), lte(destinations.serviceDate, hasta)));

    // Por chofer: entregas, fallos, efectividad, cobrado.
    const porChofer = await db.select({
        driverId: profiles.id,
        nombre: profiles.name,
        total: sql<number>`count(${destinations.id})`,
        completados: sql<number>`count(${destinations.id}) filter (where ${destinations.status} = 'completed')`,
        fallidos: sql<number>`count(${destinations.id}) filter (where ${destinations.status} = 'failed')`,
        cobrado: sql<string>`coalesce(sum(${destinations.amountToCollect}) filter (where ${destinations.collectionStatus} = 'collected'), 0)`,
        km: sql<string>`coalesce(sum(${workdays.totalKm}), 0)`,
    }).from(destinations)
        .innerJoin(workdays, eq(destinations.workdayId, workdays.id))
        .innerJoin(vehicles, eq(workdays.vehicleId, vehicles.id))
        .innerJoin(profiles, eq(vehicles.driverId, profiles.id))
        .where(and(eq(destinations.companyId, companyId), gte(destinations.serviceDate, desde), lte(destinations.serviceDate, hasta)))
        .groupBy(profiles.id, profiles.name)
        .orderBy(sql`count(${destinations.id}) desc`);

    // Por día: volumen y efectividad para ver tendencia.
    const porDia = await db.select({
        fecha: destinations.serviceDate,
        total: sql<number>`count(*)`,
        completados: sql<number>`count(*) filter (where status = 'completed')`,
    }).from(destinations)
        .where(and(eq(destinations.companyId, companyId), gte(destinations.serviceDate, desde), lte(destinations.serviceDate, hasta)))
        .groupBy(destinations.serviceDate)
        .orderBy(destinations.serviceDate);

    // Motivos de falla del rango, agrupados.
    const porMotivo = await db.select({
        motivo: destinations.failureReason,
        total: sql<number>`count(*)`,
    }).from(destinations)
        .where(and(
            eq(destinations.companyId, companyId),
            eq(destinations.status, "failed"),
            gte(destinations.serviceDate, desde),
            lte(destinations.serviceDate, hasta),
        ))
        .groupBy(destinations.failureReason)
        .orderBy(sql`count(*) desc`);

    // Detalle de entregas del rango, enlazado a la vista de evidencia.
    const detalle = await db.select({
        id: destinations.id,
        serviceDate: destinations.serviceDate,
        reference: destinations.reference,
        address: destinations.address,
        status: destinations.status,
        amountToCollect: destinations.amountToCollect,
        collectionStatus: destinations.collectionStatus,
        vehicle: vehicles.name,
    }).from(destinations)
        .leftJoin(workdays, eq(destinations.workdayId, workdays.id))
        .leftJoin(vehicles, eq(workdays.vehicleId, vehicles.id))
        .where(and(eq(destinations.companyId, companyId), gte(destinations.serviceDate, desde), lte(destinations.serviceDate, hasta)))
        .orderBy(desc(destinations.serviceDate), desc(destinations.id))
        .limit(300);

    const maxDia = Math.max(1, ...porDia.map((d) => Number(d.total)));
    const maxMotivo = Math.max(1, ...porMotivo.map((m) => Number(m.total)));
    const efectividad = Number(totales.total) > 0 ? Math.round((Number(totales.completados) / Number(totales.total)) * 100) : 0;

    return (
        <>
            <form className="mb-6 flex flex-wrap items-end gap-2">
                <input type="hidden" name="vista" value="reportes" />
                <div>
                    <label className="label">Desde</label>
                    <input type="date" name="desde" defaultValue={desde} className="input py-1.5" />
                </div>
                <div>
                    <label className="label">Hasta</label>
                    <input type="date" name="hasta" defaultValue={hasta} className="input py-1.5" />
                </div>
                <button className="btn btn-secondary py-1.5">Ver</button>
            </form>

            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Pedidos" value={Number(totales.total)} />
                <Stat label="Efectividad" value={`${efectividad}%`} color={efectividad >= 90 ? "text-done" : efectividad >= 75 ? "text-ruo-600" : "text-alert"} />
                <Stat label="Fallidos" value={Number(totales.fallidos)} color={Number(totales.fallidos) > 0 ? "text-alert" : ""} />
                {collections && <Stat label="Cobrado" value={`Bs ${Number(totales.cobrado).toFixed(2)}`} color="text-done" />}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <div className="corners border border-neutral-200 bg-white p-5">
                    <h2 className="mb-4 font-display text-lg font-bold uppercase">Por chofer</h2>
                    {porChofer.length === 0 && <p className="text-sm text-neutral-400">Sin entregas en este rango.</p>}
                    <div className="flex flex-col gap-2">
                        {porChofer.map((c) => {
                            const ef = Number(c.total) > 0 ? Math.round((Number(c.completados) / Number(c.total)) * 100) : 0;
                            return (
                                <div key={c.driverId} className="border border-neutral-100 px-3 py-2">
                                    <div className="flex items-center justify-between">
                                        <p className="text-sm font-semibold">{c.nombre}</p>
                                        <span className={`tag ${ef >= 90 ? "tag-done" : ef >= 75 ? "" : "tag-alert"}`}>{ef}% efectivo</span>
                                    </div>
                                    <p className="text-xs text-neutral-500">
                                        {Number(c.completados)}/{Number(c.total)} entregas · {Number(c.fallidos)} fallos · {Number(c.km).toFixed(1)} km{collections ? ` · Bs ${Number(c.cobrado).toFixed(2)} cobrados` : ""}
                                    </p>
                                </div>
                            );
                        })}
                    </div>
                </div>

                <div className="flex flex-col gap-4">
                    <div className="corners border border-neutral-200 bg-white p-5">
                        <h2 className="mb-4 font-display text-lg font-bold uppercase">Volumen por día</h2>
                        {porDia.length === 0 && <p className="text-sm text-neutral-400">Sin pedidos en este rango.</p>}
                        <div className="flex flex-col gap-1.5">
                            {porDia.map((d) => (
                                <div key={d.fecha} className="flex items-center gap-2 text-xs">
                                    <span className="w-20 shrink-0 text-neutral-500">{d.fecha.slice(5)}</span>
                                    <div className="h-3 rounded-full bg-gradient-to-r from-ruo-600 to-ruo-400" style={{ width: `${(Number(d.total) / maxDia) * 70}%` }} />
                                    <span className="shrink-0">{Number(d.completados)}/{Number(d.total)}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="corners border border-neutral-200 bg-white p-5">
                        <h2 className="mb-4 font-display text-lg font-bold uppercase">Motivos de falla</h2>
                        {porMotivo.length === 0 && <p className="text-sm text-neutral-400">Sin fallas en este rango.</p>}
                        <div className="flex flex-col gap-1.5">
                            {porMotivo.map((m) => (
                                <div key={m.motivo ?? "sin-motivo"} className="flex items-center gap-2 text-xs">
                                    <span className="w-40 shrink-0 truncate text-neutral-600">{m.motivo ?? "Sin motivo"}</span>
                                    <div className="h-3 rounded-full bg-gradient-to-r from-alert/80 to-alert/50" style={{ width: `${(Number(m.total) / maxMotivo) * 45}%` }} />
                                    <span className="shrink-0 font-semibold">{Number(m.total)}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            <div className="corners mt-4 border border-neutral-200 bg-white p-5">
                <h2 className="mb-4 font-display text-lg font-bold uppercase">Detalle de entregas</h2>
                {detalle.length === 0 && <p className="text-sm text-neutral-400">Sin entregas en este rango.</p>}
                <div className="flex flex-col gap-1.5">
                    {detalle.map((d) => (
                        <Link
                            key={d.id}
                            href={`/admin/entregas/${d.id}`}
                            className="group flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-neutral-100 px-3 py-2 transition-all hover:-translate-y-px hover:border-ruo-200 hover:bg-ruo-50/60 hover:shadow-sm"
                        >
                            <span className="w-20 shrink-0 text-xs text-neutral-400">{d.serviceDate.slice(5)}</span>
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{d.reference ?? d.address}</span>
                            <span className="hidden text-xs text-neutral-500 sm:inline">{d.vehicle ?? "—"}</span>
                            {collections && d.amountToCollect != null && Number(d.amountToCollect) > 0 && (
                                <span className={`text-xs font-semibold ${d.collectionStatus === "collected" ? "text-done" : "text-alert"}`}>
                                    Bs {Number(d.amountToCollect).toFixed(2)}{d.collectionStatus === "collected" ? "" : " · sin cobrar"}
                                </span>
                            )}
                            <span className={`tag ${d.status === "completed" ? "tag-done" : d.status === "failed" ? "tag-alert" : "tag-outline"}`}>
                                {d.status === "completed" ? "Entregado" : d.status === "failed" ? "Fallido" : "Pendiente"}
                            </span>
                            <span className="text-xs text-ruo-600 opacity-0 transition-opacity group-hover:opacity-100">Ver →</span>
                        </Link>
                    ))}
                </div>
                {detalle.length === 300 && <p className="mt-2 text-xs text-neutral-400">Mostrando las 300 más recientes del rango.</p>}
            </div>
        </>
    );
}
