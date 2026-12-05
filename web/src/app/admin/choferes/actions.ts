"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { CompanyError, createDriver, deleteDriver, renameDriver, resetDriverPassword } from "@/lib/companies";

const back = "/admin/vehiculos?vista=choferes";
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

export async function createDriverAction(formData: FormData) {
    const { companyId } = await requireAdmin();

    const input = {
        companyId,
        name: String(formData.get("name") ?? ""),
        email: String(formData.get("email") ?? ""),
        password: String(formData.get("password") ?? ""),
        phone: String(formData.get("phone") ?? ""),
    };

    return driverAction(async () => {
        await createDriver(input);
        return `Chofer «${input.name.trim()}» creado. Pásale su correo y contraseña.`;
    });
}

export async function renameDriverAction(formData: FormData) {
    const { companyId } = await requireAdmin();
    const id = String(formData.get("id") ?? "");
    const name = String(formData.get("name") ?? "");
    const phone = String(formData.get("phone") ?? "");
    return driverAction(async () => {
        await renameDriver(companyId, id, name, phone);
        return "Nombre actualizado.";
    });
}

export async function resetPasswordAction(formData: FormData) {
    const { companyId } = await requireAdmin();
    const id = String(formData.get("id") ?? "");
    const password = String(formData.get("password") ?? "");
    return driverAction(async () => {
        await resetDriverPassword(companyId, id, password);
        return "Contraseña actualizada. Pásale la nueva al chofer.";
    });
}

export async function deleteDriverAction(formData: FormData) {
    const { companyId } = await requireAdmin();
    const id = String(formData.get("id") ?? "");
    return driverAction(async () => {
        await deleteDriver(companyId, id);
        return "Chofer eliminado. Su vehículo quedó sin asignar.";
    });
}
