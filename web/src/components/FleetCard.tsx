"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { VehicleAvatar } from "@/components/VehicleAvatar";
import { reassignAllPending } from "@/app/admin/actions";

const LONG_PRESS_MS = 550;

export interface FleetCardData {
    id: number;
    name: string;
    plate: string;
    type: string;
    driverName: string | null;
    driverPhone: string | null;
    state: "activo" | "detenido" | "inactivo";
    done: number;
    failed: number;
    pending: number;
    total: number;
    hasDay: boolean;
}

/**
 * Tarjeta cuadrada del panel de flota. Toque normal abre el detalle; tap largo
 * (o el botón ⋯) abre la hoja de acciones rápidas: llamar al chofer, reasignar
 * todas las pendientes o ir al detalle. El brillo de estado lo dan las clases
 * fleet-* de globals.css.
 */
export function FleetCard({ v, date, otherVehicles, canReassign }: {
    v: FleetCardData;
    date: string;
    otherVehicles: { id: number; name: string }[];
    canReassign: boolean;
}) {
    const router = useRouter();
    const [sheet, setSheet] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const longPressed = useRef(false);
    const startPos = useRef<[number, number] | null>(null);
    const href = `/admin/flota/${v.id}?fecha=${date}`;

    const cancelTimer = () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
    };

    const onPointerDown = (e: React.PointerEvent) => {
        longPressed.current = false;
        startPos.current = [e.clientX, e.clientY];
        timer.current = setTimeout(() => {
            longPressed.current = true;
            setSheet(true);
        }, LONG_PRESS_MS);
    };
    const onPointerMove = (e: React.PointerEvent) => {
        if (!startPos.current) return;
        const [x, y] = startPos.current;
        if (Math.hypot(e.clientX - x, e.clientY - y) > 10) cancelTimer(); // scroll o arrastre: no es tap largo
    };
    const onPointerEnd = () => {
        cancelTimer();
        startPos.current = null;
    };
    const onClick = () => {
        if (longPressed.current) {
            longPressed.current = false; // el tap largo ya abrió la hoja: no navegar
            return;
        }
        router.push(href);
    };

    const stateLabel = v.state === "activo" ? "● En ruta" : v.state === "detenido" ? "● Detenido" : "Inactivo";

    return (
        <>
            <div
                role="link"
                tabIndex={0}
                aria-label={`${v.name}: ${stateLabel.replace("● ", "")}`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
                onClick={onClick}
                onKeyDown={(e) => { if (e.key === "Enter") router.push(href); }}
                className={`corners fleet-card group relative flex cursor-pointer select-none flex-col items-center border border-neutral-200 bg-white p-4 text-center ${
                    v.state === "activo" ? "fleet-active" : v.state === "detenido" ? "fleet-stalled" : "fleet-idle"
                }`}
                style={{ touchAction: "pan-y" }}
            >
                <button
                    type="button"
                    aria-label="Acciones rápidas"
                    onClick={(e) => { e.stopPropagation(); setSheet(true); }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full text-sm font-bold text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
                >⋯</button>
                <span className={`mb-2 flex size-14 items-center justify-center rounded-2xl transition-colors ${
                    v.state === "activo" ? "bg-done-50 text-done" : v.state === "detenido" ? "bg-alert-50 text-alert" : "bg-neutral-100 text-neutral-400"
                }`}>
                    <VehicleAvatar type={v.type} size={32} />
                </span>
                <p className="w-full truncate font-display text-sm font-bold uppercase">{v.name}</p>
                <p className="w-full truncate text-[11px] text-neutral-500">
                    {v.plate}{v.driverName ? ` · ${v.driverName}` : ""}
                </p>
                {v.total > 0 ? (
                    <>
                        <p className="mt-1.5 text-[11px] font-semibold text-neutral-600">
                            {v.done}/{v.total} entregas{v.failed > 0 ? ` · ${v.failed} fallo${v.failed > 1 ? "s" : ""}` : ""}
                        </p>
                        <span className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                            <span
                                className={`block h-full rounded-full transition-all duration-500 ${v.failed > 0 && v.pending === 0 ? "bg-alert" : "bg-gradient-to-r from-ruo-500 to-ruo-400"}`}
                                style={{ width: `${(v.done / v.total) * 100}%` }}
                            />
                        </span>
                    </>
                ) : (
                    <p className="mt-1.5 text-[11px] text-neutral-400">{v.hasDay ? "Sin paradas" : "Sin jornada"}</p>
                )}
                <span className={`mt-2 tag ${v.state === "activo" ? "tag-done" : v.state === "detenido" ? "tag-alert" : "tag-outline"}`}>
                    {stateLabel}
                </span>
            </div>

            {sheet && (
                <div
                    className="fixed inset-0 z-50 flex items-end justify-center bg-onyx-950/40 p-4 backdrop-blur-sm sm:items-center"
                    onClick={() => setSheet(false)}
                    role="presentation"
                >
                    <div
                        className="corners w-full max-w-sm border border-neutral-200 bg-white p-5 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                        role="dialog"
                        aria-label={`Acciones de ${v.name}`}
                    >
                        <div className="mb-4 flex items-center gap-3">
                            <span className={`flex size-11 items-center justify-center rounded-xl ${
                                v.state === "activo" ? "bg-done-50 text-done" : v.state === "detenido" ? "bg-alert-50 text-alert" : "bg-neutral-100 text-neutral-400"
                            }`}>
                                <VehicleAvatar type={v.type} size={26} />
                            </span>
                            <div className="min-w-0">
                                <p className="truncate font-display text-base font-bold uppercase">{v.name}</p>
                                <p className="truncate text-xs text-neutral-500">{v.plate}{v.driverName ? ` · ${v.driverName}` : ""}</p>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2">
                            <button type="button" className="btn btn-primary w-full py-2.5 text-sm" onClick={() => router.push(href)}>
                                Ver ruta en vivo
                            </button>
                            {v.driverPhone && (
                                <a href={`tel:${v.driverPhone.replace(/[^+\d]/g, "")}`} className="btn btn-secondary w-full py-2.5 text-sm">
                                    📞 Llamar a {v.driverName ?? "el chofer"}
                                </a>
                            )}
                            {canReassign && v.pending > 0 && otherVehicles.length > 0 && (
                                <form action={reassignAllPending} className="rounded-xl border border-neutral-200 p-3">
                                    <input type="hidden" name="from_vehicle_id" value={v.id} />
                                    <input type="hidden" name="date" value={date} />
                                    <label className="label">Mover las {v.pending} pendientes a…</label>
                                    <div className="flex items-center gap-2">
                                        <select name="to_vehicle_id" required className="input flex-1 py-1.5 text-sm" defaultValue="">
                                            <option value="" disabled>Elegir vehículo…</option>
                                            {otherVehicles.map((ov) => (
                                                <option key={ov.id} value={ov.id}>{ov.name}</option>
                                            ))}
                                        </select>
                                        <button className="btn btn-secondary px-3 py-1.5 text-xs">Mover</button>
                                    </div>
                                </form>
                            )}
                            <button type="button" className="btn btn-ghost w-full py-1.5 text-xs text-neutral-500" onClick={() => setSheet(false)}>
                                Cerrar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
