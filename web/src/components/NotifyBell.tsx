"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface Aviso {
    id: number;
    type: string;
    title: string;
    body: string | null;
    url: string | null;
    read: boolean;
    at: string;
}

const ICONS: Record<string, string> = {
    entrega: "✓",
    falla: "✗",
    cliente_respuesta: "◈",
    calificacion: "★",
};

function hace(at: string): string {
    const min = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000));
    if (min < 1) return "ahora";
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `hace ${h} h`;
    return `hace ${Math.floor(h / 24)} d`;
}

/** Campana del admin: contador de no leídos con polling y bandeja desplegable. */
export function NotifyBell() {
    const router = useRouter();
    const [noLeidos, setNoLeidos] = useState(0);
    const [avisos, setAvisos] = useState<Aviso[]>([]);
    const [abierto, setAbierto] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    const cargar = useCallback(async () => {
        try {
            const res = await fetch("/api/avisos", { cache: "no-store" });
            const data = await res.json();
            if (data.ok) {
                setNoLeidos(data.noLeidos);
                setAvisos(data.avisos);
            }
        } catch { /* sin sesión o sin red */ }
    }, []);

    useEffect(() => {
        const inicial = setTimeout(cargar, 0);
        const id = setInterval(cargar, 30000);
        return () => {
            clearTimeout(inicial);
            clearInterval(id);
        };
    }, [cargar]);

    // Cierra al hacer clic fuera.
    useEffect(() => {
        const cerrar = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false);
        };
        document.addEventListener("mousedown", cerrar);
        return () => document.removeEventListener("mousedown", cerrar);
    }, []);

    const marcarLeidos = async () => {
        await fetch("/api/avisos", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        setNoLeidos(0);
        setAvisos((prev) => prev.map((a) => ({ ...a, read: true })));
    };

    const ir = async (aviso: Aviso) => {
        await fetch("/api/avisos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: [aviso.id] }),
        });
        setNoLeidos((n) => Math.max(0, n - (aviso.read ? 0 : 1)));
        setAvisos((prev) => prev.map((a) => (a.id === aviso.id ? { ...a, read: true } : a)));
        setAbierto(false);
        if (aviso.url) router.push(aviso.url);
    };

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                onClick={() => setAbierto((v) => !v)}
                aria-label={noLeidos > 0 ? `${noLeidos} avisos sin leer` : "Avisos"}
                className="relative rounded-full p-2 text-ruo-100/75 transition-colors hover:bg-white/10 hover:text-white"
            >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                </svg>
                {noLeidos > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-alert px-1 text-[10px] font-bold text-white">
                        {noLeidos > 9 ? "9+" : noLeidos}
                    </span>
                )}
            </button>

            {abierto && (
                <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/60 bg-white/90 shadow-xl shadow-slate-900/15 backdrop-blur-xl">
                    <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-2.5">
                        <p className="font-display text-sm font-bold uppercase text-neutral-700">Avisos</p>
                        {noLeidos > 0 && (
                            <button type="button" onClick={marcarLeidos} className="text-xs font-semibold text-ruo-600 hover:underline">
                                Marcar todo leído
                            </button>
                        )}
                    </div>
                    <div className="max-h-96 overflow-y-auto">
                        {avisos.length === 0 && <p className="px-4 py-6 text-center text-xs text-neutral-400">Sin avisos todavía.</p>}
                        {avisos.map((a) => (
                            <button
                                key={a.id}
                                type="button"
                                onClick={() => ir(a)}
                                className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-ruo-50/70 ${a.read ? "opacity-60" : ""}`}
                            >
                                <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${a.type === "falla" ? "bg-alert-50 text-alert" : a.type === "calificacion" ? "bg-amber-50 text-amber-500" : "bg-ruo-50 text-ruo-600"}`}>
                                    {ICONS[a.type] ?? "•"}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold text-neutral-800">{a.title}</span>
                                    {a.body && <span className="block truncate text-xs text-neutral-500">{a.body}</span>}
                                    <span className="block text-[10px] text-neutral-400">{hace(a.at)}</span>
                                </span>
                                {!a.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ruo-500" />}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
