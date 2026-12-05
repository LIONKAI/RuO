import { redirect } from "next/navigation";

// Los reportes ahora viven dentro de Resumen, en la pestaña «Reportes».
export default function ReportesPage() {
    redirect("/admin/resumen?vista=reportes");
}
