import { redirect } from "next/navigation";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { supabaseServer } from "@/lib/supabase";
import { UserRole } from "@/lib/domain";

export const instant = false;

async function login(formData: FormData) {
    "use server";

    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");

    const supabase = await supabaseServer();
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
        redirect("/login?error=credenciales");
    }

    const { data: { user } } = await supabase.auth.getUser();
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();

    redirect(profile?.role === UserRole.Superadmin ? "/plataforma" : profile?.role === UserRole.Admin ? "/admin" : "/chofer");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    const { error, ok } = await searchParams;

    return (
        <div className="flex min-h-screen flex-col">
            <header className="flex h-15 items-center border-b border-white/60 bg-white/60 px-4 backdrop-blur-xl backdrop-saturate-150 sm:px-16">
                <Link href="/"><Logo size={26} /></Link>
            </header>

            <main className="flex flex-1 items-center justify-center px-4 py-12">
                <div className="corners corners-accent w-full max-w-sm border border-neutral-200 bg-white p-8">
                    <p className="eyebrow mb-1 text-ruo-600">Acceso</p>
                    <h1 className="mb-6 font-display text-3xl font-extrabold uppercase">Ingresar a RuO</h1>

                    {error && (
                        <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">
                            {error === "sin-empresa"
                                ? "Tu cuenta no está vinculada a una empresa. Contacta a soporte."
                                : "Credenciales incorrectas. Verifica tu correo y contraseña."}
                        </p>
                    )}
                    {ok === "cuenta-creada" && (
                        <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">
                            Cuenta creada. Ingresa con tu correo y contraseña.
                        </p>
                    )}

                    <form action={login} className="flex flex-col gap-4">
                        <div>
                            <label htmlFor="email" className="label">Correo</label>
                            <input id="email" name="email" type="email" required autoComplete="email" className="input" placeholder="admin@ruo.com" />
                        </div>
                        <div>
                            <div className="flex items-center justify-between">
                                <label htmlFor="password" className="label">Contraseña</label>
                                <Link href="/recuperar" className="mb-1.5 text-xs text-ruo-600 hover:underline">¿Olvidaste tu contraseña?</Link>
                            </div>
                            <input id="password" name="password" type="password" required autoComplete="current-password" className="input" placeholder="••••••••" />
                        </div>
                        <button type="submit" className="btn btn-primary mt-2 w-full py-2.5">Ingresar →</button>
                    </form>

                    <p className="mt-4 text-center text-xs text-neutral-500">
                        ¿Eres una empresa nueva? <Link href="/registro" className="text-ruo-600 underline">Regístrate aquí</Link>
                    </p>
                </div>
            </main>
        </div>
    );
}
