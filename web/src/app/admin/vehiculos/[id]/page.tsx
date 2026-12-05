import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { vehicles, profiles } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { MapPicker } from "@/components/MapPicker";
import { updateVehicle } from "../../actions";
import { vehicleTypes, UserRole } from "@/lib/domain";

export const instant = false;

export default async function EditarVehiculoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
    await connection();
    const { user, companyId } = await requireAdmin();
    const feat = user.features;
    const { id } = await params;
    const sp = await searchParams;

    const [vehicle] = await db.select().from(vehicles)
        .where(and(eq(vehicles.id, Number(id) || 0), eq(vehicles.companyId, companyId)));
    if (!vehicle) notFound();

    // Choferes elegibles: los libres más el que ya tiene este vehículo.
    const fleet = await db.select({ driverId: vehicles.driverId }).from(vehicles).where(eq(vehicles.companyId, companyId));
    const assignedIds = fleet.map((f) => f.driverId).filter((d): d is string => d !== null && d !== vehicle.driverId);
    const drivers = await db.select().from(profiles).where(and(eq(profiles.role, UserRole.Driver), eq(profiles.companyId, companyId)));
    const availableDrivers = drivers.filter((d) => !assignedIds.includes(d.id));

    return (
        <AppShell user={user} section="admin">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="eyebrow text-ruo-600">Gestión</p>
                    <h1 className="font-display text-3xl font-extrabold uppercase">Editar {vehicle.name}</h1>
                </div>
                <Link href="/admin/vehiculos" className="btn btn-ghost py-1.5 text-sm">← Vehículos</Link>
            </div>

            {sp.error && <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{sp.error}</p>}

            <div className="corners corners-accent max-w-2xl border border-neutral-200 bg-white p-5">
                <form action={updateVehicle} className="flex flex-col gap-3">
                    <input type="hidden" name="id" value={vehicle.id} />
                    <div>
                        <label className="label">Nombre</label>
                        <input name="name" required className="input" defaultValue={vehicle.name} />
                    </div>
                    <div>
                        <label className="label">Placa</label>
                        <input name="plate" required className="input" defaultValue={vehicle.plate} />
                    </div>
                    <div>
                        <label className="label">Tipo de vehículo</label>
                        <select name="type" className="input" defaultValue={vehicle.type}>
                            {Object.entries(vehicleTypes).map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="label">Consumo (L/km)</label>
                        <input name="fuel_liters_per_km" type="number" step="0.001" defaultValue={vehicle.fuelLitersPerKm} className="input" />
                    </div>
                    {feat.capacity && (
                    <div>
                        <label className="label">Capacidad (unidades) <span className="text-neutral-400 normal-case">(vacío = sin límite)</span></label>
                        <input name="capacity_units" type="number" min="1" max="10000" className="input" defaultValue={vehicle.capacityUnits ?? ""} placeholder="Ej. 20" />
                    </div>
                    )}
                    <div>
                        <label className="label">Chofer <span className="text-neutral-400 normal-case">(opcional)</span></label>
                        <select name="driver_id" className="input" defaultValue={vehicle.driverId ?? ""}>
                            <option value="">Sin chofer asignado</option>
                            {availableDrivers.map((d) => (
                                <option key={d.id} value={d.id}>{d.name}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="label">Base / depósito <span className="text-neutral-400 normal-case">(dirección, opcional)</span></label>
                        <input name="depot_address" className="input" defaultValue={vehicle.depotAddress ?? ""} placeholder="Av. Santos Dumont km 4, Santa Cruz" />
                    </div>
                    <div>
                        <label className="label">Ubicación de la base</label>
                        <MapPicker
                            hint="El marcador ya está en la base guardada: muévelo si cambió, o quítalo para usar solo la dirección."
                            initialLatitude={vehicle.depotLatitude}
                            initialLongitude={vehicle.depotLongitude}
                        />
                    </div>
                    <div className="flex gap-2">
                        <button className="btn btn-primary">Guardar cambios</button>
                        <Link href="/admin/vehiculos" className="btn btn-ghost">Cancelar</Link>
                    </div>
                </form>
            </div>
        </AppShell>
    );
}
