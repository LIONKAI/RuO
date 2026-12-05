"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { reportPosition } from "@/app/chofer/actions";

/**
 * Reporta la posición del chofer al workday como máximo una vez cada
 * `intervalMs` mientras la vista esté abierta. El permiso se pide con un
 * gesto del usuario (botón), porque si el navegador lo bloqueó alguna vez
 * ya no vuelve a preguntar solo — hay que explicar cómo reactivarlo.
 */
export function GpsReporter({ workdayId, intervalMs = 15000 }: { workdayId: number; intervalMs?: number }) {
    const [state, setState] = useState<"pedir" | "on" | "error" | "denegado">("pedir");
    const lastSentAt = useRef(0);
    const sending = useRef(false);
    const watch = useRef<number | null>(null);

    useEffect(() => () => {
        if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    }, []);

    const start = useCallback(() => {
        if (!navigator.geolocation) {
            setState("error");
            return;
        }
        if (watch.current != null) return;

        const send = (pos: GeolocationPosition) => {
            const now = Date.now();
            if (sending.current || now - lastSentAt.current < intervalMs) return;

            sending.current = true;
            lastSentAt.current = now;

            const fd = new FormData();
            fd.set("workday_id", String(workdayId));
            fd.set("latitude", String(pos.coords.latitude));
            fd.set("longitude", String(pos.coords.longitude));

            reportPosition(fd)
                .then((r) => setState(r?.ok ? "on" : "error"))
                .catch(() => setState("error"))
                .finally(() => {
                    sending.current = false;
                });
        };

        watch.current = navigator.geolocation.watchPosition(send, (err) => {
            // 1 = PERMISSION_DENIED: el navegador ya no volverá a preguntar.
            setState(err.code === 1 ? "denegado" : "error");
            if (watch.current != null) {
                navigator.geolocation.clearWatch(watch.current);
                watch.current = null;
            }
        }, {
            enableHighAccuracy: true,
            maximumAge: intervalMs,
        });
    }, [workdayId, intervalMs]);

    // Arranque automático solo si el permiso YA está concedido (no molesta);
    // si está denegado se muestran las instrucciones sin gastar el prompt.
    useEffect(() => {
        navigator.permissions?.query({ name: "geolocation" as PermissionName }).then((result) => {
            if (result.state === "granted") start();
            else if (result.state === "denied") setState("denegado");
        }).catch(() => {
            // Firefox no implementa query para geolocation: intentar directo.
            start();
        });
    }, [start]);

    if (state === "pedir") {
        return (
            <button type="button" onClick={start} className="tag border-ruo-300 bg-ruo-50 text-ruo-700 transition-transform active:scale-95">
                <span className="inline-block size-1.5 rounded-full bg-ruo-500" />
                Activar GPS — necesario para la ruta
            </button>
        );
    }

    if (state === "denegado") {
        return (
            <span className="tag tag-alert" title="Toca el candado o ícono de ajustes en la barra del navegador → Permisos → Ubicación → Permitir, y recarga">
                <span className="inline-block size-1.5 rounded-full bg-alert" />
                GPS bloqueado — actívalo en el candado del navegador
            </span>
        );
    }

    if (state === "error") {
        return (
            <button type="button" onClick={start} className="tag tag-alert transition-transform active:scale-95">
                <span className="inline-block size-1.5 rounded-full bg-alert" />
                GPS sin señal — reintentar
            </button>
        );
    }

    return (
        <span className="tag tag-done">
            <span className="live-dot inline-block size-1.5 rounded-full bg-done" />
            GPS transmitiendo
        </span>
    );
}
