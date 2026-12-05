"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { supabaseBrowser } from "@/lib/supabase-browser";

/** El correo de Supabase aterriza aquí con la sesión de recuperación en la URL. */
export default function ActualizarClavePage() {
    const [estado, setEstado] = useState<"form" | "ok" | "error">("form");
    const [mensaje, setMensaje] = useState("");

    // El enlace del correo trae ?code= (PKCE): se intercambia por la sesión
    // de recuperación; con token en #hash el cliente lo detecta solo.
    useEffect(() => {
        const code = new URLSearchParams(window.location.search).get("code");
        if (code) {
            supabaseBrowser().auth.exchangeCodeForSession(code).catch(() => {
                setEstado("error");
                setMensaje("El enlace venció o ya fue usado. Pide uno nuevo.");
            });
        }
    }, []);

    const guardar = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const password = String(data.get("password") ?? "");
        const confirm = String(data.get("confirm") ?? "");

        if (password.length < 8) {
            setEstado("error");
            setMensaje("La contraseña debe tener al menos 8 caracteres.");
            return;
        }
        if (password !== confirm) {
            setEstado("error");
            setMensaje("Las contraseñas no coinciden.");
            return;
        }

        const supabase = supabaseBrowser();
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
            setEstado("error");
            setMensaje("El enlace venció o ya fue usado. Pide uno nuevo.");
        } else {
            setEstado("ok");
        }
    };

    return (
        <div className="flex min-h-screen flex-col">
            <header className="flex h-15 items-center border-b border-white/60 bg-white/60 px-4 backdrop-blur-xl backdrop-saturate-150 sm:px-16">
                <Link href="/"><Logo size={26} /></Link>
            </header>

            <main className="flex flex-1 items-center justify-center px-4 py-12">
                <div className="corners corners-accent w-full max-w-sm border border-neutral-200 bg-white p-8">
                    <p className="eyebrow mb-1 text-ruo-600">Recuperación</p>
                    <h1 className="mb-6 font-display text-3xl font-extrabold uppercase">Nueva clave</h1>

                    {estado === "ok" ? (
                        <>
                            <p className="mb-4 rounded-xl border border-done bg-done-50 px-3 py-2 text-sm text-done">
                                Contraseña actualizada. Ya puedes ingresar con tu clave nueva.
                            </p>
                            <Link href="/login" className="btn btn-primary w-full py-2.5">Ir a ingresar →</Link>
                        </>
                    ) : (
                        <>
                            {estado === "error" && (
                                <p className="mb-4 rounded-xl border border-alert bg-alert-50 px-3 py-2 text-sm text-alert">{mensaje}</p>
                            )}
                            <form onSubmit={guardar} className="flex flex-col gap-4">
                                <div>
                                    <label htmlFor="password" className="label">Contraseña nueva</label>
                                    <input id="password" name="password" type="password" required autoComplete="new-password" className="input" placeholder="Mínimo 8 caracteres" />
                                </div>
                                <div>
                                    <label htmlFor="confirm" className="label">Repite la contraseña</label>
                                    <input id="confirm" name="confirm" type="password" required autoComplete="new-password" className="input" placeholder="••••••••" />
                                </div>
                                <button type="submit" className="btn btn-primary mt-2 w-full py-2.5">Guardar clave →</button>
                            </form>
                        </>
                    )}
                </div>
            </main>
        </div>
    );
}
