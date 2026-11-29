import { connection } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { profiles, vehicles } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { CompanyError, createDriver, deleteDriver, renameDriver, resetDriverPassword } from "@/lib/companies";
import { AppShell } from "@/components/AppShell";
import { UserRole } from "@/lib/domain";

export const instant = false;

const back = "/admin/choferes";
const withMsg = (key: "ok" | "error", msg: string) => `${back}?${key}=${encodeURIComponent(msg)}`;

/** Envuelve una operación de chofer con el patrón mensaje-en-URL. */
async function driverAction(operation: () => Promise<string>): Promise<never> {
    let target: string;
    try {
        target = withMsg("ok", await operation());
    } catch (error) {
        console.error("[driverAction]", error);
        target = withMsg("error", error instanceof CompanyError ? error.message : "No se pudo completar la operación.");
    }
    revalidatePath(back);
    redirect(target);
}

async function createDriverAction(formData: FormData) {
    "use server";
    const { companyId } = await requireAdmin();

    const input = {
        companyId,
        name: String(formData.get("name") ?? ""),
        email: String(formData.get("email") ?? ""),
        password: String(formData.get("password") ?? ""),
    };

    return driverAction(async () => {
        await createDriver(input);
        return `Chofer «${input.name.trim()}» creado. Pásale su correo y contraseña.`;
    });
}

async function renameDriverAction(formData: FormData) {
    "use server";
    const { companyId } = await requireAdmin();
    const id = String(formData.get("id") ?? "");
    const name = String(formData.get("name") ?? "");
    return driverAction(async () => {
        await renameDriver(companyId, id, name);
        return "Nombre actualizado.";
    });
}

async function resetPasswordAction(formData: FormData) {
    "use server";
    const { companyId } = await requireAdmin();
    const id = String(formData.get("id") ?? "");
    const password = String(formData.get("password") ?? "");
    return driverAction(async () => {
        await resetDriverPassword(companyId, id, password);
        return "Contraseña actualizada. Pásale la nueva al chofer.";
    });
}

async function deleteDriverAction(formData: FormData) {
    "use server";
    const { companyId } = await requireAdmin();
    const id = String(formData.get("id") ?? "");
    return driverAction(async () => {
        await deleteDriver(companyId, id);
        return "Chofer eliminado. Su vehículo quedó sin asignar.";
    });
}

export default async function ChoferesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    await connection();
    const { user, companyId } = await requireAdmin();
    const sp = await searchParams;

    const drivers = await db.select({
        p: profiles,
        vehicle: vehicles,
    })
        .from(profiles)
        .leftJoin(vehicles, eq(vehicles.driverId, profiles.id))
        .where(and(eq(profiles.companyId, companyId), eq(profiles.role, UserRole.Driver)))
        .orderBy(profiles.name);

    return (
        <AppShell user={user} section="admin">
            <p className="eyebrow mb-1 text-ruo-600">Equipo</p>
            <h1 className="mb-6 font-display text-3xl font-extrabold uppercase">Choferes</h1>

            {sp.ok && <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">{sp.ok}</p>}
            {sp.error && <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{sp.error}</p>}

            <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
                <div className="corners corners-accent border border-neutral-200 bg-white p-5">
                    <h2 className="mb-1 font-display text-lg font-bold uppercase">Nuevo chofer</h2>
                    <p className="mb-4 text-xs text-neutral-500">La cuenta queda lista al instante: el chofer entra a /chofer con este correo y contraseña.</p>
                    <form action={createDriverAction} className="flex flex-col gap-3">
                        <div>
                            <label className="label">Nombre</label>
                            <input name="name" required className="input" placeholder="Juan Pérez" />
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
                    {drivers.map(({ p, vehicle }) => (
                        <details key={p.id} className="corners group border border-neutral-200 bg-white p-5">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                                <div>
                                    <p className="font-display text-lg font-bold uppercase">{p.name}</p>
                                    <p className="text-xs text-neutral-500">
                                        {vehicle ? `Vehículo: ${vehicle.name} (${vehicle.plate})` : "Sin vehículo — asígnale uno en la sección Vehículos"}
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
                                    <button className="btn btn-secondary px-3 py-1.5 text-xs">Renombrar</button>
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
                    {drivers.length === 0 && (
                        <div className="corners border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
                            Aún no hay choferes. Crea el primero con el formulario.
                        </div>
                    )}
                </div>
            </div>
        </AppShell>
    );
}
