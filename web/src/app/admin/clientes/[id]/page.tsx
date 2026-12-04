import { connection } from "next/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, destinations, vehicles, workdays } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { MapPicker } from "@/components/MapPicker";
import { WeekdayPicker } from "@/components/WeekdayPicker";
import { deleteCustomer, toggleCustomerActive, updateCustomer } from "../actions";
import { normalizePhone, weekdaysSummary } from "@/lib/services/recurrence";
import { DestinationStatus, destinationStatusLabel } from "@/lib/domain";

export const instant = false;

/**
 * Condición de historial: pedidos vinculados al cliente o con el mismo
 * teléfono (últimos 8 dígitos — cubre filas anteriores a la vinculación
 * automática y formatos con/sin prefijo 591).
 */
function historyWhere(customerId: number, phone: string | null) {
    const digits = normalizePhone(phone).slice(-8);
    const linked = eq(destinations.customerId, customerId);
    if (digits.length !== 8) return linked;
    return or(linked, sql`right(regexp_replace(coalesce(${destinations.phone}, ''), '\\D', '', 'g'), 8) = ${digits}`);
}

export default async function ClienteDetallePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
    await connection();
    const { user, companyId } = await requireAdmin();
    if (!user.features.recurring) redirect("/admin");
    const feat = user.features;
    const { id } = await params;
    const sp = await searchParams;

    const [customer] = await db.select().from(customers)
        .where(and(eq(customers.id, Number(id) || 0), eq(customers.companyId, companyId)));
    if (!customer) notFound();

    const where = and(eq(destinations.companyId, companyId), historyWhere(customer.id, customer.phone));

    const [totales] = await db.select({
        total: sql<number>`count(*)`,
        completados: sql<number>`count(*) filter (where ${destinations.status} = 'completed')`,
        fallidos: sql<number>`count(*) filter (where ${destinations.status} = 'failed')`,
        cobrado: sql<string>`coalesce(sum(${destinations.amountToCollect}) filter (where ${destinations.collectionStatus} = 'collected'), 0)`,
        ultima: sql<string>`max(${destinations.serviceDate})`,
    }).from(destinations).where(where);

    const history = await db.select({ dest: destinations, vehicle: vehicles })
        .from(destinations)
        .leftJoin(workdays, eq(workdays.id, destinations.workdayId))
        .leftJoin(vehicles, eq(vehicles.id, workdays.vehicleId))
        .where(where)
        .orderBy(desc(destinations.serviceDate), desc(destinations.id))
        .limit(60);

    const efectividad = Number(totales.total) > 0 ? Math.round((Number(totales.completados) / Number(totales.total)) * 100) : 0;

    return (
        <AppShell user={user} section="admin">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="eyebrow text-ruo-600">{weekdaysSummary(customer.weekdays)}</p>
                    <h1 className="font-display text-3xl font-extrabold uppercase">{customer.name}</h1>
                </div>
                <div className="flex items-center gap-2">
                    <span className={`tag ${customer.active ? "tag-accent" : "tag-alert"}`}>{customer.active ? "Activo" : "Pausado"}</span>
                    <Link href="/admin/clientes" className="btn btn-ghost py-1.5 text-sm">← Clientes</Link>
                </div>
            </div>

            {sp.ok && <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">{sp.ok}</p>}
            {sp.error && <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{sp.error}</p>}

            <div className="grid gap-4 lg:grid-cols-2">
                <div className="flex flex-col gap-4">
                    <div className="corners corners-accent border border-neutral-200 bg-white p-5">
                        <h2 className="mb-4 font-display text-lg font-bold uppercase">Datos y recurrencia</h2>
                        <form action={updateCustomer} className="flex flex-col gap-3">
                            <input type="hidden" name="id" value={customer.id} />
                            <div>
                                <label className="label">Nombre / negocio</label>
                                <input name="name" required className="input" defaultValue={customer.name} />
                            </div>
                            <div>
                                <label className="label">Teléfono (WhatsApp)</label>
                                <input name="phone" className="input" defaultValue={customer.phone ?? ""} />
                            </div>
                            <div>
                                <label className="label">Dirección</label>
                                <input name="address" required className="input" defaultValue={customer.address} />
                            </div>
                            <div>
                                <label className="label">Ubicación exacta</label>
                                <MapPicker
                                    hint="El marcador está en la ubicación guardada."
                                    initialLatitude={customer.latitude}
                                    initialLongitude={customer.longitude}
                                />
                            </div>
                            <div>
                                <label className="label">Días de reparto <span className="text-neutral-400 normal-case">(vacío = sin recurrencia)</span></label>
                                <WeekdayPicker selected={customer.weekdays} />
                            </div>
                            {(feat.capacity || feat.collections) && (
                                <div className="grid grid-cols-2 gap-3">
                                    {feat.capacity && (
                                        <div>
                                            <label className="label">Unidades habituales</label>
                                            <input name="demand_units" type="number" min="1" max="1000" defaultValue={customer.demandUnits} className="input" />
                                        </div>
                                    )}
                                    {feat.collections && (
                                        <div>
                                            <label className="label">Cobro habitual (Bs)</label>
                                            <input name="amount" type="number" min="0" step="0.01" className="input" defaultValue={customer.amountToCollect ?? ""} placeholder="0.00" />
                                        </div>
                                    )}
                                </div>
                            )}
                            {feat.timeWindows && (
                                <div>
                                    <label className="label">Ventana de entrega <span className="text-neutral-400 normal-case">(opcional)</span></label>
                                    <div className="flex items-center gap-1">
                                        <input name="window_start" type="time" className="input px-2" defaultValue={customer.windowStart ?? ""} />
                                        <span className="text-xs text-neutral-400">a</span>
                                        <input name="window_end" type="time" className="input px-2" defaultValue={customer.windowEnd ?? ""} />
                                    </div>
                                </div>
                            )}
                            <div>
                                <label className="label">Notas <span className="text-neutral-400 normal-case">(opcional)</span></label>
                                <input name="notes" className="input" defaultValue={customer.notes ?? ""} />
                            </div>
                            <button className="btn btn-primary">Guardar cambios</button>
                        </form>
                        <div className="mt-4 flex flex-wrap gap-2 border-t border-neutral-100 pt-4">
                            <form action={toggleCustomerActive}>
                                <input type="hidden" name="id" value={customer.id} />
                                <button className="btn btn-secondary px-3 py-1.5 text-xs">
                                    {customer.active ? "Pausar recurrencia" : "Reactivar"}
                                </button>
                            </form>
                            <form action={deleteCustomer}>
                                <input type="hidden" name="id" value={customer.id} />
                                <button className="btn btn-ghost px-3 py-1.5 text-xs text-alert">Eliminar cliente</button>
                            </form>
                        </div>
                    </div>
                </div>

                <div className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {[
                            ["Entregas", Number(totales.total), ""],
                            ["Efectividad", `${efectividad}%`, efectividad >= 90 ? "text-done" : efectividad >= 75 ? "text-ruo-600" : "text-alert"],
                            ["Cobrado", `Bs ${Number(totales.cobrado).toFixed(2)}`, "text-done"],
                            ["Última", totales.ultima ? String(totales.ultima).slice(5) : "—", ""],
                        ].map(([label, value, color]) => (
                            <div key={label as string} className="corners border border-neutral-200 bg-white p-3">
                                <p className="eyebrow mb-1">{label}</p>
                                <p className={`font-display text-xl font-extrabold ${color}`}>{value}</p>
                            </div>
                        ))}
                    </div>

                    <div className="corners border border-neutral-200 bg-white p-5">
                        <h2 className="mb-4 font-display text-lg font-bold uppercase">Historial de entregas</h2>
                        {history.length === 0 && <p className="text-sm text-neutral-400">Aún no hay entregas de este cliente.</p>}
                        <div className="flex flex-col gap-1.5">
                            {history.map(({ dest, vehicle }) => (
                                <Link key={dest.id} href={`/admin/entregas/${dest.id}`} className="flex items-center justify-between gap-2 border border-neutral-100 px-3 py-2 transition-shadow hover:shadow-sm">
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold">{dest.serviceDate} · {dest.reference}</p>
                                        <p className="truncate text-xs text-neutral-500">
                                            {vehicle?.name ?? "Sin asignar"}
                                            {dest.amountToCollect != null && Number(dest.amountToCollect) > 0 ? ` · Bs ${Number(dest.amountToCollect).toFixed(2)}` : ""}
                                            {dest.failureReason ? ` · ${dest.failureReason}` : ""}
                                        </p>
                                    </div>
                                    <span className={`tag shrink-0 ${dest.status === DestinationStatus.Completed ? "tag-done" : dest.status === DestinationStatus.Failed ? "tag-alert" : "tag-outline"}`}>
                                        {destinationStatusLabel[dest.status as DestinationStatus]}
                                    </span>
                                </Link>
                            ))}
                        </div>
                        {history.length === 60 && <p className="mt-2 text-[11px] text-neutral-400">Se muestran las 60 más recientes.</p>}
                    </div>
                </div>
            </div>
        </AppShell>
    );
}
