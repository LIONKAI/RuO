"use client";

import { useEffect, useState } from "react";
import { RouteMap, type MapStop } from "./MapLoader";

interface FleetPosition {
    id: number;
    vehiculo: string;
    chofer: string | null;
    enCurso: boolean;
    lat: number;
    lng: number;
    at: string | null;
}

/** Cuánto hace del último reporte, en lenguaje humano para el tooltip. */
function hace(iso: string | null): string {
    if (!iso) return "sin señal";
    const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 60) return `hace ${s}s`;
    if (s < 3600) return `hace ${Math.floor(s / 60)}min`;
    return `hace ${Math.floor(s / 3600)}h`;
}

const FRESCO_MS = 90_000;

/**
 * Mapa de flota en vivo del panel admin: consulta /api/flota cada `intervalMs`
 * y mueve los marcadores sin recargar la página. Las posiciones las escribe
 * el GpsReporter del chofer (workdays.last_latitude).
 */
export function LiveFleetMap({
    geometry,
    height = 520,
    mobileHeight = 300,
    intervalMs = 10_000,
    focusId = null,
}: {
    geometry?: [number, number][] | null;
    height?: number;
    mobileHeight?: number;
    intervalMs?: number;
    /** Si viene, solo se dibuja la posición de ese vehículo (vista de detalle). */
    focusId?: number | null;
}) {
    const [positions, setPositions] = useState<FleetPosition[]>([]);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        let cancelled = false;
        const tick = async () => {
            try {
                const res = await fetch("/api/flota", { cache: "no-store" });
                if (!res.ok) return;
                const data = await res.json();
                if (!cancelled && data?.ok) {
                    setPositions(data.posiciones as FleetPosition[]);
                    setNow(Date.now());
                }
            } catch {
                /* Sin señal un ciclo: se reintenta en el siguiente. */
            }
        };
        void tick();
        const timer = setInterval(tick, intervalMs);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [intervalMs]);

    const stops: MapStop[] = positions.filter((p) => focusId == null || p.id === focusId).map((p) => {
        const fresh = p.at != null && now - new Date(p.at).getTime() < FRESCO_MS;
        return {
            latitude: p.lat,
            longitude: p.lng,
            status: fresh && p.enCurso ? "live" : "stale",
            label: `${p.vehiculo}${p.chofer ? ` · ${p.chofer}` : ""} — ${hace(p.at)}`,
        };
    });

    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-neutral-500">
                    🚚 {stops.length === 0 ? "Sin señal todavía" : focusId != null ? "Posición en vivo" : `${stops.length} conductor${stops.length === 1 ? "" : "es"} en el mapa`} — actualiza cada {Math.round(intervalMs / 1000)}s
                </p>
                <span className="tag tag-outline">
                    <span className="live-dot inline-block size-1.5 rounded-full bg-ruo-600" />
                    En vivo
                </span>
            </div>
            <RouteMap stops={stops} geometry={geometry ?? null} height={height} mobileHeight={mobileHeight} />
        </div>
    );
}
