import { connection } from "next/server";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicles, profiles } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { MapPicker } from "@/components/MapPicker";
import { createVehicle, deleteVehicle } from "../actions";
import { createDriverAction, deleteDriverAction, renameDriverAction, resetPasswordAction } from "../choferes/actions";
import { UserRole, vehicleTypes } from "@/lib/domain";

export const instant = false;

export default async function VehiculosPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    // Render por request: la página usa la fecha/hora actual (hoy en Bolivia, ETA).
    await connection();
    const { user, companyId } = await requireAdmin();
    const feat = user.features;
    const sp = await searchParams;

    const fleet = await db.select({ v: vehicles, driver: profiles })
        .from(vehicles)
        .leftJoin(profiles, eq(vehicles.driverId, profiles.id))
        .where(eq(vehicles.companyId, companyId))
        .orderBy(vehicles.id);

    // Todos los choferes con su vehículo (si tienen): alimenta la pestaña de choferes
    // y el select de choferes libres del formulario de vehículo.
    const team = await db.select({ p: profiles, vehicle: vehicles })
        .from(profiles)
        .leftJoin(vehicles, eq(vehicles.driverId, profiles.id))
        .where(and(eq(profiles.companyId, companyId), eq(profiles.role, UserRole.Driver)))
        .orderBy(profiles.name);
    const availableDrivers = team.filter((t) => !t.vehicle).map((t) => t.p);

    const vista = sp.vista === "choferes" ? "choferes" : "vehiculos";

    return (
        <AppShell user={user} section="admin">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="eyebrow text-ruo-600">Gestión operativa</p>
                    <h1 className="font-display text-3xl font-extrabold uppercase">Logística</h1>
                </div>
                <nav className="flex gap-1 rounded-full border border-neutral-200 bg-white/70 p-1">
                    {[["vehiculos", "Vehículos"], ["choferes", "Choferes"]].map(([v, label]) => (
                        <Link
                            key={v}
                            href={`/admin/vehiculos?vista=${v}`}
                            aria-current={vista === v ? "page" : undefined}
                            className={`rounded-full px-4 py-1.5 text-sm transition-colors ${vista === v ? "bg-ruo-600 font-semibold text-white shadow" : "text-neutral-500 hover:text-neutral-800"}`}
                        >
                            {label}
                        </Link>
                    ))}
                </nav>
            </div>
            {sp.ok && <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">{sp.ok}</p>}
            {sp.error && <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{sp.error}</p>}

            {vista === "vehiculos" ? (
                <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
                    <div className="corners corners-accent border border-neutral-200 bg-white p-5">
                        <h2 className="mb-4 font-display text-lg font-bold uppercase">Nuevo vehículo</h2>
                        <form action={createVehicle} className="flex flex-col gap-3">
                            <div>
                                <label className="label">Nombre</label>
                                <input name="name" required className="input" placeholder="Camioneta 1" />
                            </div>
                            <div>
                                <label className="label">Placa</label>
                                <input name="plate" required className="input" placeholder="4520-KLX" />
                            </div>
                            <div>
                                <label className="label">Tipo de vehículo</label>
                                <select name="type" className="input" defaultValue="camioneta">
                                    {Object.entries(vehicleTypes).map(([value, label]) => (
                                        <option key={value} value={value}>{label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="label">Consumo (L/km)</label>
                                <input name="fuel_liters_per_km" type="number" step="0.001" defaultValue="0.10" className="input" />
                            </div>
                            {feat.capacity && (
                                <div>
                                    <label className="label">Capacidad (unidades) <span className="text-neutral-400 normal-case">(vacío = sin límite)</span></label>
                                    <input name="capacity_units" type="number" min="1" max="10000" className="input" placeholder="Ej. 20" />
                                </div>
                            )}
                            <div>
                                <label className="label">Chofer <span className="text-neutral-400 normal-case">(opcional)</span></label>
                                <select name="driver_id" className="input">
                                    <option value="">Sin chofer asignado</option>
                                    {availableDrivers.map((d) => (
                                        <option key={d.id} value={d.id}>{d.name}</option>
                                    ))}
                                </select>
                                {availableDrivers.length === 0 && (
                                    <p className="mt-1 text-[11px] text-neutral-500">
                                        No hay choferes libres. Créalos en la pestaña «Choferes».
                                    </p>
                                )}
                            </div>
                            <div>
                                <label className="label">Base / depósito <span className="text-neutral-400 normal-case">(dirección, opcional)</span></label>
                                <input name="depot_address" className="input" placeholder="Av. Santos Dumont km 4, Santa Cruz" />
                            </div>
                            <div>
                                <label className="label">Ubicación de la base <span className="text-neutral-400 normal-case">(opcional)</span></label>
                                <MapPicker hint="Toca el mapa para marcar la base (o arrastra el marcador). Si lo dejas vacío, se busca por dirección." />
                            </div>
                            <button className="btn btn-primary">+ Registrar vehículo</button>
                        </form>
                    </div>

                    <div className="flex flex-col gap-3">
                        {fleet.map(({ v, driver }) => (
                            <div key={v.id} className="corners flex items-center justify-between border border-neutral-200 bg-white p-5">
                                <div>
                                    <p className="font-display text-lg font-bold uppercase">{v.name} <span className="text-sm font-normal text-neutral-500">{v.plate}</span></p>
                                    <p className="text-xs text-neutral-500">
                                        {driver ? `Chofer: ${driver.name}` : "Sin chofer asignado"}
                                        {` · ${v.fuelLitersPerKm} L/km`}
                                        {v.capacityUnits != null ? ` · capacidad ${v.capacityUnits}` : ""}
                                        {v.depotAddress ? ` · ⌂ ${v.depotAddress}` : " · sin base"}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Link href={`/admin/vehiculos/${v.id}`} className="btn btn-ghost px-3 py-2 text-xs text-ruo-600">Editar</Link>
                                    <form action={deleteVehicle}>
                                        <input type="hidden" name="id" value={v.id} />
                                        <button className="btn btn-ghost px-3 py-2 text-xs text-alert">Eliminar</button>
                                    </form>
                                </div>
                            </div>
                        ))}
                        {fleet.length === 0 && <div className="corners border border-neutral-200 bg-white p-6 text-sm text-neutral-500">Sin vehículos registrados.</div>}
                    </div>
                </div>
            ) : (
                <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
                    <div className="corners corners-accent border border-neutral-200 bg-white p-5">
                        <h2 className="mb-1 font-display text-lg font-bold uppercase">Nuevo chofer</h2>
                        <p className="mb-4 text-xs text-neutral-500">La cuenta queda lista al instante: el chofer entra a /chofer con este correo y contraseña.</p>
                        <form action={createDriverAction} className="flex flex-col gap-3">
                            <div>
                                <label className="label">Nombre</label>
                                <input name="name" required className="input" placeholder="Juan Pérez" />
                                            <input name="phone" type="tel" className="input py-1.5" placeholder="Teléfono" />
                            </div>
                            <div>
                                <label className="label">Correo</label>
                                <input name="email" type="email" required className="input" placeholder="juan@empresa.com" />
                            </div>
                            <div>
                                <label className="label">Contraseña <span className="normal-case text-neutral-400">(mín. 8 caracteres)</span></label>
                                <input name="password" type="password" required minLength={8} autoComplete="new-password" className="input" placeholder="••••••••" />
                            </div>
                            <button className="btn btn-primary">+ Crear chofer</button>
                        </form>
                    </div>

                    <div className="flex flex-col gap-3">
                        {team.map(({ p, vehicle }) => (
                            <details key={p.id} className="corners group border border-neutral-200 bg-white p-5">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                                    <div>
                                        <p className="font-display text-lg font-bold uppercase">{p.name}</p>
                                        <p className="text-xs text-neutral-500">
                                            {vehicle ? `Vehículo: ${vehicle.name} (${vehicle.plate})` : "Sin vehículo — asígnale uno al crearlo o editarlo"}
                                        </p>
                                    </div>
                                    <span className={`tag ${vehicle ? "tag-accent" : "tag-outline"}`}>{vehicle ? "Asignado" : "Libre"}</span>
                                </summary>
                                <div className="mt-4 flex flex-col gap-3 border-t border-neutral-100 pt-4">
                                    <form action={renameDriverAction} className="flex flex-wrap items-end gap-2">
                                        <input type="hidden" name="id" value={p.id} />
                                        <div className="flex-1">
                                            <label className="label">Nombre</label>
                                            <input name="name" required defaultValue={p.name} className="input py-1.5" />
                                        </div>
                                        <div className="flex-1">
                                            <label className="label">Teléfono</label>
                                            <input name="phone" type="tel" defaultValue={p.phone ?? ""} className="input py-1.5" placeholder="70000000" />
                                        </div>
                                        <button className="btn btn-secondary px-3 py-1.5 text-xs">Guardar</button>
                                    </form>
                                    <form action={resetPasswordAction} className="flex flex-wrap items-end gap-2">
                                        <input type="hidden" name="id" value={p.id} />
                                        <div className="flex-1">
                                            <label className="label">Nueva contraseña <span className="normal-case text-neutral-400">(mín. 8)</span></label>
                                            <input name="password" type="password" required minLength={8} autoComplete="new-password" className="input py-1.5" placeholder="••••••••" />
                                        </div>
                                        <button className="btn btn-secondary px-3 py-1.5 text-xs">Restablecer</button>
                                    </form>
                                    <form action={deleteDriverAction}>
                                        <input type="hidden" name="id" value={p.id} />
                                        <button className="btn btn-ghost px-3 py-1.5 text-xs text-alert">
                                            Eliminar cuenta{vehicle ? " (el vehículo queda sin chofer)" : ""}
                                        </button>
                                    </form>
                                </div>
                            </details>
                        ))}
                        {team.length === 0 && (
                            <div className="corners border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
                                Aún no hay choferes. Crea el primero con el formulario.
                            </div>
                        )}
                    </div>
                </div>
            )}
        </AppShell>
    );
}
