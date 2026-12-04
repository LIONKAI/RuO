import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { customersOf } from "@/lib/customers";
import { AppShell } from "@/components/AppShell";
import { MapPicker } from "@/components/MapPicker";
import { WeekdayPicker } from "@/components/WeekdayPicker";
import { createCustomer } from "./actions";
import { weekdaysSummary } from "@/lib/services/recurrence";

export const instant = false;

export default async function ClientesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    await connection();
    const { user, companyId } = await requireAdmin();
    if (!user.features.recurring) redirect("/admin");
    const feat = user.features;
    const sp = await searchParams;

    const customers = await customersOf(companyId);

    return (
        <AppShell user={user} section="admin">
            <p className="eyebrow mb-1 text-ruo-600">Reparto recurrente</p>
            <h1 className="mb-6 font-display text-3xl font-extrabold uppercase">Clientes</h1>

            {sp.ok && <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">{sp.ok}</p>}
            {sp.error && <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{sp.error}</p>}

            <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
                <div className="corners corners-accent border border-neutral-200 bg-white p-5">
                    <h2 className="mb-1 font-display text-lg font-bold uppercase">Nuevo cliente</h2>
                    <p className="mb-4 text-xs text-neutral-500">
                        Los clientes con días de reparto entran solos al pool: botón «Generar recurrentes» en Pedidos.
                    </p>
                    <form action={createCustomer} className="flex flex-col gap-3">
                        <div>
                            <label className="label">Nombre / negocio</label>
                            <input name="name" required className="input" placeholder="Tienda Doña Mary" />
                        </div>
                        <div>
                            <label className="label">Teléfono (WhatsApp)</label>
                            <input name="phone" className="input" placeholder="70012345" />
                        </div>
                        <div>
                            <label className="label">Dirección</label>
                            <input name="address" required className="input" placeholder="Calle Sucre 45, Santa Cruz" />
                        </div>
                        <div>
                            <label className="label">Ubicación exacta</label>
                            <MapPicker hint="Toca el mapa donde es la entrega. Si no marcas nada, se busca por dirección." />
                        </div>
                        <div>
                            <label className="label">Días de reparto <span className="text-neutral-400 normal-case">(vacío = sin recurrencia)</span></label>
                            <WeekdayPicker />
                        </div>
                        {(feat.capacity || feat.collections) && (
                            <div className="grid grid-cols-2 gap-3">
                                {feat.capacity && (
                                    <div>
                                        <label className="label">Unidades habituales</label>
                                        <input name="demand_units" type="number" min="1" max="1000" defaultValue="1" className="input" />
                                    </div>
                                )}
                                {feat.collections && (
                                    <div>
                                        <label className="label">Cobro habitual (Bs)</label>
                                        <input name="amount" type="number" min="0" step="0.01" className="input" placeholder="0.00" />
                                    </div>
                                )}
                            </div>
                        )}
                        {feat.timeWindows && (
                            <div>
                                <label className="label">Ventana de entrega <span className="text-neutral-400 normal-case">(opcional)</span></label>
                                <div className="flex items-center gap-1">
                                    <input name="window_start" type="time" className="input px-2" />
                                    <span className="text-xs text-neutral-400">a</span>
                                    <input name="window_end" type="time" className="input px-2" />
                                </div>
                            </div>
                        )}
                        <div>
                            <label className="label">Notas <span className="text-neutral-400 normal-case">(opcional)</span></label>
                            <input name="notes" className="input" placeholder="Bidón retornable · timbre roto, tocar fuerte" />
                        </div>
                        <button className="btn btn-primary">+ Registrar cliente</button>
                    </form>
                </div>

                <div className="flex flex-col gap-3">
                    {customers.map((c) => (
                        <Link key={c.id} href={`/admin/clientes/${c.id}`} className="corners flex items-center justify-between border border-neutral-200 bg-white p-5 transition-shadow hover:shadow-md">
                            <div>
                                <p className="font-display text-lg font-bold uppercase">{c.name}</p>
                                <p className="text-xs text-neutral-500">
                                    {c.address}{c.phone ? ` · ${c.phone}` : ""}
                                </p>
                                <p className="mt-1 text-xs text-neutral-400">{weekdaysSummary(c.weekdays)}{c.notes ? ` · ${c.notes}` : ""}</p>
                            </div>
                            <span className={`tag ${c.active && c.weekdays.length > 0 ? "tag-accent" : c.active ? "tag-outline" : "tag-alert"}`}>
                                {c.active ? (c.weekdays.length > 0 ? "Recurrente" : "Activo") : "Pausado"}
                            </span>
                        </Link>
                    ))}
                    {customers.length === 0 && (
                        <div className="corners border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
                            Sin clientes registrados. Ideal para repartos fijos: bidones de agua, farmacias, tiendas semanales.
                        </div>
                    )}
                </div>
            </div>
        </AppShell>
    );
}
