import { connection } from "next/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { destinations } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { MapPicker } from "@/components/MapPicker";
import { updateDestination } from "../../actions";

export const instant = false;

export default async function EditarPedidoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
    await connection();
    const { user, companyId } = await requireAdmin();
    const feat = user.features;
    const { id } = await params;
    const sp = await searchParams;

    const [pedido] = await db.select().from(destinations)
        .where(and(eq(destinations.id, Number(id) || 0), eq(destinations.companyId, companyId)));
    if (!pedido) notFound();

    // Solo el pool se edita: en ruta la parada ya tiene posición y tramos calculados.
    if (pedido.workdayId !== null) redirect(`/admin/pedidos?fecha=${pedido.serviceDate}&error=${encodeURIComponent("Ese pedido ya está asignado a una ruta.")}`);

    const back = `/admin/pedidos?fecha=${pedido.serviceDate}`;

    return (
        <AppShell user={user} section="admin">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="eyebrow text-ruo-600">Pool · {pedido.serviceDate}</p>
                    <h1 className="font-display text-3xl font-extrabold uppercase">Editar pedido</h1>
                </div>
                <Link href={back} className="btn btn-ghost py-1.5 text-sm">← Pedidos</Link>
            </div>

            {sp.error && <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{sp.error}</p>}

            <div className="corners corners-accent max-w-2xl border border-neutral-200 bg-white p-5">
                <form action={updateDestination} className="grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="id" value={pedido.id} />
                    <input type="hidden" name="date" value={pedido.serviceDate} />
                    <div className="sm:col-span-2">
                        <label className="label">Dirección</label>
                        <input name="address" required className="input" defaultValue={pedido.address} />
                    </div>
                    <div>
                        <label className="label">Referencia / cliente</label>
                        <input name="reference" required className="input" defaultValue={pedido.reference} />
                    </div>
                    <div>
                        <label className="label">Teléfono (WhatsApp)</label>
                        <input name="phone" className="input" defaultValue={pedido.phone ?? ""} />
                    </div>
                    {feat.collections && (
                        <div>
                            <label className="label">Cobrar al entregar (Bs) <span className="text-neutral-400 normal-case">(opcional)</span></label>
                            <input name="amount" type="number" min="0" step="0.01" className="input" defaultValue={pedido.amountToCollect ?? ""} placeholder="0.00" />
                        </div>
                    )}
                    {feat.capacity && (
                        <div>
                            <label className="label">Unidades de carga</label>
                            <input name="demand_units" type="number" min="1" max="1000" defaultValue={pedido.demandUnits} className="input" />
                        </div>
                    )}
                    {feat.timeWindows && (
                        <div>
                            <label className="label">Ventana de entrega <span className="text-neutral-400 normal-case">(opcional)</span></label>
                            <div className="flex items-center gap-1">
                                <input name="window_start" type="time" className="input px-2" defaultValue={pedido.windowStart ?? ""} />
                                <span className="text-xs text-neutral-400">a</span>
                                <input name="window_end" type="time" className="input px-2" defaultValue={pedido.windowEnd ?? ""} />
                            </div>
                        </div>
                    )}
                    <div>
                        <label className="label">Notas para el chofer <span className="text-neutral-400 normal-case">(opcional)</span></label>
                        <input name="notes" className="input" defaultValue={pedido.notes ?? ""} placeholder="Bidón retornable · portón azul" />
                    </div>
                    <div className="sm:col-span-2">
                        <label className="label">Ubicación exacta</label>
                        <MapPicker
                            pinLabel="●"
                            hint="El marcador está en la ubicación guardada: muévelo si la dirección cambió de punto."
                            initialLatitude={pedido.latitude}
                            initialLongitude={pedido.longitude}
                        />
                    </div>
                    <div className="flex gap-2 sm:col-span-2">
                        <button className="btn btn-primary">Guardar cambios</button>
                        <Link href={back} className="btn btn-ghost">Cancelar</Link>
                    </div>
                </form>
            </div>
        </AppShell>
    );
}
