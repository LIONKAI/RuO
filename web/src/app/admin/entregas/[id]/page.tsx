import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { destinations, workdays, vehicles } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { AppShell } from "@/components/AppShell";
import { DestinationStatus } from "@/lib/domain";

export const instant = false;

const fmtTime = (d: Date | null) => d ? new Date(d).toLocaleString("es-BO", { dateStyle: "medium", timeStyle: "short" }) : "—";
const money = (n: number) => `Bs ${n.toFixed(2)}`;

async function signedUrl(path: string | null): Promise<string | null> {
    if (!path) return null;
    const { data } = await supabaseAdmin().storage.from("pod").createSignedUrl(path, 3600);
    return data?.signedUrl ?? null;
}

export default async function EntregaDetallePage({ params }: { params: Promise<{ id: string }> }) {
    await connection();
    const { user, companyId } = await requireAdmin();
    const { id } = await params;

    const rows = await db.select({ dest: destinations, day: workdays, vehicle: vehicles })
        .from(destinations)
        .leftJoin(workdays, eq(workdays.id, destinations.workdayId))
        .leftJoin(vehicles, eq(vehicles.id, workdays.vehicleId))
        .where(and(eq(destinations.id, Number(id) || 0), eq(destinations.companyId, companyId)));
    const row = rows[0];
    if (!row) notFound();
    const { dest, day, vehicle } = row;

    const [photoUrl, signatureUrl] = await Promise.all([
        signedUrl(dest.podPhotoPath),
        signedUrl(dest.podSignaturePath),
    ]);

    const estado = dest.status === DestinationStatus.Completed ? ["Entregado", "tag-done"]
        : dest.status === DestinationStatus.Failed ? ["Fallido", "tag-alert"] : ["Pendiente", "tag-outline"];

    const datos: [string, React.ReactNode][] = [
        ["Dirección", dest.address],
        ["Teléfono", dest.phone ?? "—"],
        ["Referencia", dest.reference ?? "—"],
        ["Vehículo", vehicle?.name ?? "—"],
        ["Fecha de jornada", day?.date ?? "—"],
        dest.windowStart ? ["Ventana horaria", `${dest.windowStart} – ${dest.windowEnd ?? ""}`] : null,
        dest.status === DestinationStatus.Completed ? ["Entregado el", fmtTime(dest.completedAt)] : null,
        dest.status === DestinationStatus.Failed ? ["Fallido el", fmtTime(dest.failedAt)] : null,
        dest.recipientName ? ["Recibió", dest.recipientName] : null,
        dest.failureReason ? ["Motivo de falla", dest.failureReason] : null,
        dest.notes ? ["Notas de entrega", dest.notes] : null,
        dest.podNote ? ["Nota del chofer", dest.podNote] : null,
        dest.customerResponse ? ["Respuesta del cliente", dest.customerResponse === "en_casa" ? "✓ Confirmó que está en casa" : "⚠ Avisó que no puede recibir"] : null,
        dest.rating != null ? ["Calificación", `${"★".repeat(dest.rating)}${"☆".repeat(5 - dest.rating)} (${dest.rating}/5)${dest.ratingComment ? ` — “${dest.ratingComment}”` : ""}`] : null,
        dest.deliveredLatitude != null ? ["Ubicación de entrega",
            <a key="gps" className="text-ruo-600 underline" target="_blank" rel="noreferrer"
                href={`https://www.google.com/maps?q=${dest.deliveredLatitude},${dest.deliveredLongitude}`}>
                Ver en Google Maps
            </a>] : null,
    ].filter(Boolean) as [string, React.ReactNode][];

    return (
        <AppShell user={user} section="admin">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="eyebrow text-ruo-600">Evidencia de entrega</p>
                    <h1 className="font-display text-2xl font-extrabold sm:text-3xl">Parada {dest.position ?? "—"} · {dest.reference}</h1>
                </div>
                <div className="flex items-center gap-2">
                    <span className={`tag ${estado[1]}`}>{estado[0]}</span>
                    <Link href="/admin/resumen" className="btn btn-ghost py-1.5 text-sm">Volver</Link>
                </div>
            </div>

            {dest.amountToCollect != null && Number(dest.amountToCollect) > 0 && (
                <div className={`mb-4 rounded-xl border p-4 ${dest.collectionStatus === "collected" ? "border-done/30 bg-done-50" : "border-alert/30 bg-alert-50"}`}>
                    <p className="text-sm font-semibold">
                        Cobranza: {money(Number(dest.amountToCollect))}
                        {dest.collectionStatus === "collected"
                            ? ` — cobrado${dest.paymentMethod ? ` en ${dest.paymentMethod}` : ""}`
                            : dest.collectionStatus === "not_collected" ? " — NO cobrado" : ""}
                    </p>
                </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
                <div className="corners border border-neutral-200 bg-white p-5">
                    <p className="eyebrow mb-3">Datos</p>
                    <dl className="flex flex-col gap-2.5 text-sm">
                        {datos.map(([k, v]) => (
                            <div key={k} className="flex gap-3">
                                <dt className="w-32 shrink-0 text-neutral-500">{k}</dt>
                                <dd className="font-medium break-words">{v}</dd>
                            </div>
                        ))}
                    </dl>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    <div className="corners flex flex-col border border-neutral-200 bg-white p-5">
                        <p className="eyebrow mb-3">Foto de entrega</p>
                        {photoUrl
                            ? (
                                <div>
                                    <a href={photoUrl} target="_blank" rel="noreferrer" className="flex h-36 w-36 items-center justify-center overflow-hidden rounded-xl border border-neutral-100 bg-neutral-50">
                                        <img src={photoUrl} alt="Foto de entrega" className="h-full w-full object-cover transition-transform hover:scale-105" />
                                    </a>
                                    <p className="mt-1.5 flex h-4 gap-3 text-xs">
                                        <a href={photoUrl} target="_blank" rel="noreferrer" className="font-semibold text-ruo-600 hover:underline">Ampliar</a>
                                        <a href={photoUrl} download={`entrega-${dest.id}.jpg`} className="font-semibold text-ruo-600 hover:underline">Descargar</a>
                                    </p>
                                </div>
                            )
                            : <p className="text-sm text-neutral-400">Sin foto registrada.</p>}
                    </div>
                    <div className="corners flex flex-col border border-neutral-200 bg-white p-5">
                        <p className="eyebrow mb-3">Firma del receptor</p>
                        {signatureUrl
                            ? (
                                <div>
                                    <a href={signatureUrl} target="_blank" rel="noreferrer" className="flex h-36 w-36 items-center justify-center overflow-hidden rounded-xl border border-neutral-100 bg-white">
                                        <img src={signatureUrl} alt="Firma" className="max-h-full max-w-full object-contain p-2 transition-transform hover:scale-105" />
                                    </a>
                                    <p className="mt-1.5 flex h-4 gap-3 text-xs">
                                        <a href={signatureUrl} target="_blank" rel="noreferrer" className="font-semibold text-ruo-600 hover:underline">Ampliar</a>
                                        <a href={signatureUrl} download={`firma-${dest.id}.png`} className="font-semibold text-ruo-600 hover:underline">Descargar</a>
                                    </p>
                                </div>
                            )
                            : <p className="text-sm text-neutral-400">Sin firma registrada.</p>}
                    </div>
                </div>
            </div>
        </AppShell>
    );
}
