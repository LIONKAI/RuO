/**
 * Comparador de jornada: entregas por hora del día consultado (barras) contra
 * el promedio de los últimos días operados (línea punteada). SVG puro, sin
 * dependencias — se renderiza en el servidor.
 * Las horas ya vienen agregadas en hora Bolivia (índices 0-23).
 */
export function JornadaChart({ dia, tipico, horaActual }: {
    dia: number[];
    tipico: number[];
    /** Hora Bolivia actual (0-23) solo si se consulta hoy; si no, null. */
    horaActual: number | null;
}) {
    const HORA_INICIO = 6;
    const HORA_FIN = 21;
    const horas = Array.from({ length: HORA_FIN - HORA_INICIO + 1 }, (_, i) => HORA_INICIO + i);
    const max = Math.max(1, ...horas.map((h) => Math.max(dia[h] ?? 0, tipico[h] ?? 0)));

    const W = 100; // viewBox en porcentajes: el SVG escala solo
    const H = 42;
    const slot = W / horas.length;
    const barW = slot * 0.52;

    // Puntos de la línea del día típico
    const puntos = horas.map((h, i) => {
        const x = i * slot + slot / 2;
        const y = H - 4 - ((tipico[h] ?? 0) / max) * (H - 12);
        return `${x},${y}`;
    });

    // Ritmo acumulado hasta la hora actual (solo para hoy)
    let insight: { texto: string; adelante: boolean } | null = null;
    if (horaActual != null) {
        const acumDia = horas.filter((h) => h <= horaActual).reduce((s, h) => s + (dia[h] ?? 0), 0);
        const acumTipico = horas.filter((h) => h <= horaActual).reduce((s, h) => s + (tipico[h] ?? 0), 0);
        const diff = Math.round(acumDia - acumTipico);
        if (diff !== 0) {
            insight = {
                texto: diff > 0 ? `${diff} entrega${diff === 1 ? "" : "s"} adelante del ritmo habitual` : `${-diff} entrega${diff === -1 ? "" : "s"} atrás del ritmo habitual`,
                adelante: diff > 0,
            };
        }
    }

    const totalDia = dia.reduce((a, b) => a + b, 0);
    if (totalDia === 0 && tipico.every((t) => t === 0)) return null;

    return (
        <div className="corners mb-5 border border-neutral-200 bg-white p-4">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <p className="eyebrow">Ritmo del día · entregas por hora</p>
                {insight
                    ? <p className={`text-xs font-bold ${insight.adelante ? "text-done" : "text-alert"}`}>{insight.adelante ? "▲" : "▼"} {insight.texto}</p>
                    : horaActual != null && <p className="text-xs font-semibold text-neutral-500">Al ritmo habitual</p>}
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full" preserveAspectRatio="none" role="img" aria-label="Entregas por hora comparadas con un día típico">
                {horas.map((h, i) => {
                    const v = dia[h] ?? 0;
                    const barH = (v / max) * (H - 12);
                    return (
                        <rect
                            key={h}
                            x={i * slot + (slot - barW) / 2}
                            y={H - 4 - barH}
                            width={barW}
                            height={Math.max(barH, v > 0 ? 1 : 0)}
                            rx={0.8}
                            className="fill-ruo-400"
                            opacity={horaActual != null && h > horaActual ? 0.25 : 0.9}
                        />
                    );
                })}
                <polyline
                    points={puntos.join(" ")}
                    fill="none"
                    className="stroke-neutral-400"
                    strokeWidth={0.7}
                    strokeDasharray="1.6 1.2"
                    vectorEffect="non-scaling-stroke"
                />
                {horaActual != null && horaActual >= HORA_INICIO && horaActual <= HORA_FIN && (
                    <line
                        x1={(horaActual - HORA_INICIO) * slot + slot}
                        y1={2}
                        x2={(horaActual - HORA_INICIO) * slot + slot}
                        y2={H - 4}
                        className="stroke-ruo-600"
                        strokeWidth={0.5}
                        strokeDasharray="1 1"
                        vectorEffect="non-scaling-stroke"
                    />
                )}
            </svg>
            <div className="mt-1 flex items-center justify-between text-[10px] text-neutral-400">
                <span>6am</span>
                <span className="flex items-center gap-3">
                    <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-ruo-400" /> este día</span>
                    <span className="flex items-center gap-1"><span className="inline-block h-0 w-3 border-t border-dashed border-neutral-400" /> día típico</span>
                </span>
                <span>9pm</span>
            </div>
        </div>
    );
}
