"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Revalida los datos del servidor cada `intervalMs` — pantalla de monitoreo. */
export function AutoRefresh({ intervalMs = 30_000 }: { intervalMs?: number }) {
    const router = useRouter();
    useEffect(() => {
        const id = setInterval(() => router.refresh(), intervalMs);
        return () => clearInterval(id);
    }, [router, intervalMs]);
    return null;
}

/** Reloj de pared para el modo monitoreo (hora Bolivia). */
export function MonitorClock() {
    const [ahora, setAhora] = useState<string>("");
    useEffect(() => {
        const tick = () => setAhora(new Date().toLocaleTimeString("es-BO", { timeZone: "America/La_Paz", hour: "2-digit", minute: "2-digit" }));
        tick();
        const id = setInterval(tick, 15_000);
        return () => clearInterval(id);
    }, []);
    return <span className="font-display text-2xl font-extrabold tabular-nums text-white">{ahora}</span>;
}
