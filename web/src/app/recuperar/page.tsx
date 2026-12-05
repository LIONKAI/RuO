import { redirect } from "next/navigation";
import Link from "next/link";
import { headers } from "next/headers";
import { Logo } from "@/components/Logo";
import { supabaseServer } from "@/lib/supabase";

export const instant = false;

async function sendReset(formData: FormData) {
    "use server";

    const email = String(formData.get("email") ?? "").trim();
    const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://ruo-lac.vercel.app";

    if (email) {
        const supabase = await supabaseServer();
        await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/actualizar-clave` });
    }

    // Mensaje neutro siempre: no revelar si el correo existe o no.
    redirect("/recuperar?ok=enviado");
}

export default async function RecuperarPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
    const { ok } = await searchParams;

    return (
        <div className="flex min-h-screen flex-col">
            <header className="flex h-15 items-center border-b border-white/60 bg-white/60 px-4 backdrop-blur-xl backdrop-saturate-150 sm:px-16">
                <Link href="/"><Logo size={26} /></Link>
            </header>

            <main className="flex flex-1 items-center justify-center px-4 py-12">
                <div className="corners corners-accent w-full max-w-sm border border-neutral-200 bg-white p-8">
                    <p className="eyebrow mb-1 text-ruo-600">Recuperación</p>
                    <h1 className="mb-2 font-display text-3xl font-extrabold uppercase">Restablecer clave</h1>
                    <p className="mb-6 text-sm text-neutral-500">Te enviaremos un enlace a tu correo para elegir una contraseña nueva.</p>

                    {ok === "enviado" && (
                        <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">
                            Listo — si el correo está registrado, el enlace ya va en camino. Revisa también spam.
                        </p>
                    )}

                    <form action={sendReset} className="flex flex-col gap-4">
                        <div>
                            <label htmlFor="email" className="label">Correo</label>
                            <input id="email" name="email" type="email" required autoComplete="email" className="input" placeholder="admin@ruo.com" />
                        </div>
                        <button type="submit" className="btn btn-primary mt-2 w-full py-2.5">Enviar enlace →</button>
                    </form>

                    <p className="mt-4 text-center text-xs text-neutral-500">
                        <Link href="/login" className="text-ruo-600 underline">← Volver a ingresar</Link>
                    </p>
                </div>
            </main>
        </div>
    );
}
