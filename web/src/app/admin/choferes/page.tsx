import { redirect } from "next/navigation";

// Los choferes ahora se gestionan dentro de Vehículos.
export default function ChoferesPage() {
    redirect("/admin/vehiculos");
}
