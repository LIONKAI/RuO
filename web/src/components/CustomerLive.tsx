"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface Live {
    estado: "pending" | "completed" | "failed";
    enRuta: boolean;
    paradasAntes: number | null;
    etaMinutos: number | null;
    customerResponse: string | null;
    rating: number | null;
    posicionAt?: string | null;
}

/**
 * Interacción del cliente final en la página pública de seguimiento:
 * polling cada 12s (refresca el SSR cuando algo cambia), botones de
 * disponibilidad mientras el pedido va en camino y calificación post-entrega.
 */
export function CustomerLive({ token, initial }: { token: string; initial: Live }) {
    const router = useRouter();
    const [live, setLive] = useState(initial);
    const [enviando, setEnviando] = useState(false);
    const [stars, setStars] = useState(0);
    const [comment, setComment] = useState("");
    const [rated, setRated] = useState(initial.rating != null);

    useEffect(() => {
        const id = setInterval(async () => {
            try {
                const res = await fetch(`/api/seguimiento/${token}`, { cache: "no-store" });
                const data = await res.json();
                if (!data.ok) return;
                setLive((prev) => {
                    const posAt = data.posicion?.at ?? null;
                    const changed = prev.estado !== data.estado
                        || prev.paradasAntes !== data.paradasAntes
                        || prev.etaMinutos !== data.etaMinutos
                        || prev.customerResponse !== data.customerResponse
                        || prev.posicionAt !== posAt;
                    if (changed) router.refresh(); // el mapa SSR se redibuja con la posición nueva
                    return { ...prev, ...data, posicionAt: posAt };
                });
            } catch { /* sin red: se reintenta solo */ }
        }, 12000);
        return () => clearInterval(id);
    }, [token, router]);

    const post = useCallback(async (body: Record<string, unknown>) => {
        setEnviando(true);
        try {
            const res = await fetch(`/api/seguimiento/${token}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            return res.ok;
        } finally {
            setEnviando(false);
        }
    }, [token]);

    const responder = async (response: "en_casa" | "no_puede") => {
        if (await post({ action: "responder", response })) {
            setLive((prev) => ({ ...prev, customerResponse: response }));
        }
    };

    const calificar = async () => {
        if (stars === 0) return;
        if (await post({ action: "calificar", stars, comment })) {
            setRated(true);
        }
    };

    return (
        <div className="flex flex-col gap-4">
            {/* ETA en vivo */}
            {live.estado === "pending" && live.enRuta && (
                <div className="corners border border-ruo-200/70 bg-ruo-50/70 p-5 text-center">
                    <p className="eyebrow mb-1 text-ruo-600">Tiempo estimado de llegada</p>
                    <p className="font-display text-5xl font-extrabold text-ruo-700">
                        {live.etaMinutos != null ? `~${Math.max(1, live.etaMinutos)}` : "—"}
                        <span className="text-xl font-bold"> min</span>
                    </p>
                    <p className="mt-1 text-xs text-neutral-500">
                        {live.paradasAntes === 0 ? "Eres la próxima parada — prepárate" : `${live.paradasAntes} parada${(live.paradasAntes ?? 0) > 1 ? "s" : ""} antes que la tuya`}
                    </p>
                </div>
            )}

            {/* Disponibilidad */}
            {live.estado === "pending" && (
                <div className="corners border border-neutral-200 bg-white p-5">
                    <p className="eyebrow mb-3">¿Puedes recibir hoy?</p>
                    {live.customerResponse ? (
                        <p className="text-sm font-semibold text-done">
                            ✓ Avisaste que {live.customerResponse === "en_casa" ? "estás en casa" : "no puedes recibir"} — gracias.
                        </p>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            <button disabled={enviando} onClick={() => responder("en_casa")} className="btn btn-success flex-1 py-2.5 text-sm">
                                ✓ Estoy en casa
                            </button>
                            <button disabled={enviando} onClick={() => responder("no_puede")} className="btn btn-secondary flex-1 py-2.5 text-sm">
                                ✗ No puedo recibir hoy
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Calificación */}
            {live.estado === "completed" && (
                <div className="corners border border-neutral-200 bg-white p-5">
                    {rated ? (
                        <p className="text-center text-sm font-semibold text-done">✓ ¡Gracias por tu calificación!</p>
                    ) : (
                        <>
                            <p className="eyebrow mb-2 text-center">¿Cómo estuvo el servicio?</p>
                            <div className="mb-3 flex justify-center gap-1">
                                {[1, 2, 3, 4, 5].map((n) => (
                                    <button
                                        key={n}
                                        type="button"
                                        onClick={() => setStars(n)}
                                        aria-label={`${n} estrella${n > 1 ? "s" : ""}`}
                                        className={`text-3xl transition-transform hover:scale-125 active:scale-95 ${n <= stars ? "text-amber-400" : "text-neutral-300"}`}
                                    >
                                        ★
                                    </button>
                                ))}
                            </div>
                            {stars > 0 && (
                                <>
                                    <input
                                        value={comment}
                                        onChange={(e) => setComment(e.target.value)}
                                        maxLength={500}
                                        placeholder="Comentario (opcional)"
                                        className="input mb-2 py-1.5 text-sm"
                                    />
                                    <button disabled={enviando} onClick={calificar} className="btn btn-primary w-full py-2 text-sm">
                                        Enviar calificación
                                    </button>
                                </>
                            )}
                        </>
                    )}
                </div>
            )}
        </div>
    );
}
