import { connection } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { companies, profiles } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase";
import { regenerateApiKey } from "@/lib/companies";
import { FEATURES, resolveFeatures, type FeatureKey } from "@/lib/features";
import { AppShell } from "@/components/AppShell";
import { ThemeSetting } from "@/components/ThemeSetting";

export const instant = false;

const back = "/admin/config";

async function logout() {
    "use server";
    const supabase = await supabaseServer();
    await supabase.auth.signOut();
    redirect("/login");
}

async function saveProfile(formData: FormData) {
    "use server";
    const { user, companyId } = await requireAdmin();
    const name = String(formData.get("name") ?? "").trim().slice(0, 80);
    const companyName = String(formData.get("company_name") ?? "").trim().slice(0, 80);
    if (!name || !companyName) redirect(`${back}?error=${encodeURIComponent("El nombre y la empresa no pueden quedar vacíos.")}`);

    await db.update(profiles).set({ name, updatedAt: new Date() }).where(eq(profiles.id, user.id));
    await db.update(companies).set({ name: companyName, updatedAt: new Date() }).where(eq(companies.id, companyId));
    // El nombre vive en la sesión cacheada: revalidar todo el árbol.
    revalidatePath("/", "layout");
    redirect(`${back}?ok=${encodeURIComponent("Datos actualizados.")}`);
}

async function changeEmail(formData: FormData) {
    "use server";
    await requireAdmin();
    const email = String(formData.get("email") ?? "").trim().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(`${back}?error=${encodeURIComponent("Correo inválido.")}`);

    const supabase = await supabaseServer();
    const { error } = await supabase.auth.updateUser({ email });
    if (error) redirect(`${back}?error=${encodeURIComponent("No se pudo cambiar el correo: " + error.message)}`);
    redirect(`${back}?ok=${encodeURIComponent("Te enviamos un correo de confirmación a la nueva dirección — el cambio se aplica cuando lo confirmes.")}`);
}

async function regenerateKey() {
    "use server";
    const { companyId } = await requireAdmin();
    await regenerateApiKey(companyId);
    revalidatePath(back);
    redirect(`${back}?ok=${encodeURIComponent("Clave regenerada. Actualiza el bot de WhatsApp con la nueva.")}`);
}

async function saveFeatures(formData: FormData) {
    "use server";
    const { companyId } = await requireAdmin();
    const features = Object.fromEntries(
        (Object.keys(FEATURES) as FeatureKey[]).map((key) => [key, formData.get(`feat_${key}`) === "on"]),
    );
    await db.update(companies).set({ features, updatedAt: new Date() }).where(eq(companies.id, companyId));
    // Los flags viven en la sesión (SessionUser): revalidar todo el árbol
    // para que nav, páginas y acciones vean el cambio enseguida.
    revalidatePath("/", "layout");
    redirect(`${back}?ok=${encodeURIComponent("Funciones actualizadas.")}`);
}

async function saveWebhook(formData: FormData) {
    "use server";
    const { companyId } = await requireAdmin();
    const url = String(formData.get("webhook_url") ?? "").trim().slice(0, 300);
    if (url && !/^https:\/\/.+/.test(url)) redirect(`${back}?error=${encodeURIComponent("La URL del webhook debe empezar con https://")}`);

    await db.update(companies).set({ notifyWebhookUrl: url || null, updatedAt: new Date() }).where(eq(companies.id, companyId));
    revalidatePath(back);
    redirect(`${back}?ok=${encodeURIComponent(url ? "Notificaciones automáticas activadas." : "Webhook eliminado.")}`);
}

export default async function ConfigPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    await connection();
    const { user, companyId } = await requireAdmin();
    const sp = await searchParams;

    const [company] = await db.select().from(companies).where(eq(companies.id, companyId));
    const features = resolveFeatures(company?.features);

    return (
        <AppShell user={user} section="admin">
            <div className="mx-auto max-w-2xl">
                <p className="eyebrow mb-1 text-ruo-600">Empresa</p>
                <h1 className="mb-6 font-display text-3xl font-extrabold uppercase">Configuración</h1>

            {sp.ok && <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">{sp.ok}</p>}
            {sp.error && <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{sp.error}</p>}

            <div className="flex flex-col gap-4">
                <div className="corners corners-accent border border-neutral-200 bg-white p-5">
                    <h2 className="mb-3 font-display text-lg font-bold uppercase">Tu cuenta y empresa</h2>
                    <form action={saveProfile} className="flex flex-col gap-3">
                        <div>
                            <label className="label">Tu nombre</label>
                            <input name="name" required defaultValue={user.name} maxLength={80} className="input" />
                        </div>
                        <div>
                            <label className="label">Nombre de la empresa</label>
                            <input name="company_name" required defaultValue={company?.name ?? ""} maxLength={80} className="input" />
                        </div>
                        <button className="btn btn-primary self-start px-4 py-2 text-xs">Guardar datos</button>
                    </form>
                    <form action={changeEmail} className="mt-4 flex flex-col gap-2 border-t border-neutral-100 pt-4">
                        <div>
                            <label className="label">Correo de acceso</label>
                            <input name="email" type="email" required defaultValue={user.email} maxLength={120} className="input" />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button className="btn btn-secondary px-4 py-2 text-xs">Cambiar correo</button>
                            <p className="text-[11px] text-neutral-500">Te llega un correo de confirmación a la nueva dirección.</p>
                        </div>
                    </form>
                </div>

                <div className="corners border border-neutral-200 bg-white p-5">
                    <h2 className="mb-3 font-display text-lg font-bold uppercase">Apariencia</h2>
                    <ThemeSetting />
                </div>

                <div className="corners border border-neutral-200 bg-white p-5">
                    <h2 className="mb-1 font-display text-lg font-bold uppercase">Exportar datos</h2>
                    <p className="mb-3 text-xs text-neutral-500">
                        Descarga tus clientes en CSV (se abre en Excel): nombre, teléfono, dirección, ubicación y condiciones habituales.
                    </p>
                    <a href="/api/exportar/clientes" download className="btn btn-secondary inline-block px-4 py-2 text-xs">⬇ Exportar clientes (CSV)</a>
                </div>

                <div className="corners border border-neutral-200 bg-white p-5">
                    <h2 className="mb-1 font-display text-lg font-bold uppercase">Funciones de la plataforma</h2>
                    <p className="mb-3 text-xs text-neutral-500">
                        Activa solo lo que tu operación usa. Lo desactivado desaparece de las pantallas del admin y del chofer.
                    </p>
                    <form action={saveFeatures} className="flex flex-col gap-2">
                        {(Object.keys(FEATURES) as FeatureKey[]).map((key) => (
                            <label key={key} className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/60 bg-white/40 px-4 py-3 shadow-sm transition-all hover:bg-white/70 has-checked:border-ruo-300/60 has-checked:bg-ruo-50/60">
                                <span>
                                    <span className="block text-sm font-semibold">{FEATURES[key].label}</span>
                                    <span className="block text-xs text-neutral-500">{FEATURES[key].description}</span>
                                </span>
                                <input type="checkbox" name={`feat_${key}`} defaultChecked={features[key]} className="peer sr-only" />
                                <span className="switch" aria-hidden="true" />
                            </label>
                        ))}
                        <button className="btn btn-primary mt-1 self-start px-4 py-2 text-xs">Guardar funciones</button>
                    </form>
                </div>

                <div className="corners corners-accent border border-neutral-200 bg-white p-5">
                    <h2 className="mb-1 font-display text-lg font-bold uppercase">API key del bot</h2>
                    <p className="mb-3 text-xs text-neutral-500">
                        Úsala en n8n / WhatsApp como <code className="bg-neutral-100 px-1">Authorization: Bearer &lt;clave&gt;</code> en
                        <code className="bg-neutral-100 px-1">POST /api/pedidos</code>. Identifica a tu empresa: los pedidos del bot caen en tu pool.
                    </p>
                    <code className="mb-3 block overflow-x-auto border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs break-all">{company?.apiKey}</code>
                    <form action={regenerateKey}>
                        <button className="btn btn-ghost px-3 py-2 text-xs text-alert">Regenerar clave (invalida la actual)</button>
                    </form>
                </div>

                {features.whatsapp && (
                <div className="corners border border-neutral-200 bg-white p-5">
                    <h2 className="mb-1 font-display text-lg font-bold uppercase">Notificaciones WhatsApp automáticas</h2>
                    <p className="mb-3 text-xs text-neutral-500">
                        Pega la URL de tu webhook de n8n. RuO le enviará un evento cuando un pedido <b>sale en ruta</b>,
                        se <b>entrega</b> o <b>falla</b> — n8n lo convierte en el mensaje de WhatsApp al cliente, con su link de seguimiento.
                    </p>
                    <form action={saveWebhook} className="flex flex-col gap-2">
                        <input
                            name="webhook_url"
                            defaultValue={company?.notifyWebhookUrl ?? ""}
                            className="input text-xs"
                            placeholder="https://tu-n8n.com/webhook/ruo-notificaciones"
                        />
                        <div className="flex gap-2">
                            <button className="btn btn-primary px-4 py-2 text-xs">Guardar webhook</button>
                        </div>
                    </form>
                    {company?.notifyWebhookUrl
                        ? <p className="mt-2 text-xs text-done">✓ Activo — los clientes reciben aviso automático.</p>
                        : <p className="mt-2 text-xs text-neutral-400">Sin configurar — los avisos se envían manual desde Pedidos.</p>}
                </div>
                )}

                <div className="corners border border-neutral-200 bg-white p-5">
                    <h2 className="mb-1 font-display text-lg font-bold uppercase">Sesión</h2>
                    <p className="mb-3 text-xs text-neutral-500">Cierra la sesión en este dispositivo.</p>
                    <form action={logout}>
                        <button className="btn btn-ghost px-4 py-2 text-xs text-alert">Cerrar sesión</button>
                    </form>
                </div>
            </div>
            </div>
        </AppShell>
    );
}
