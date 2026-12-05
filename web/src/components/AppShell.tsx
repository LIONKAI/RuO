import Link from "next/link";
import { Logo } from "./Logo";
import { NavLinks } from "./NavLinks";
import { NotifyBell } from "./NotifyBell";
import { BottomNav } from "./BottomNav";
import { PushSubscribe } from "./PushSubscribe";
import { type SessionUser } from "@/lib/supabase";

// Panel al centro: de ahí sale toda la información del día.
const adminNav = [
    ["/admin/pedidos", "Pedidos"],
    ["/admin/clientes", "Clientes", "recurring"],
    ["/admin", "Panel"],
    ["/admin/vehiculos", "Logística"],
    ["/admin/resumen", "Resumen"],
] as const;

const driverNav = [["/chofer", "Mi ruta"]] as const;

const plataformaNav = [["/plataforma", "Empresas"]] as const;

export function AppShell({ user, section, children }: { user: SessionUser; section: "admin" | "chofer" | "plataforma"; children: React.ReactNode }) {
    // Las secciones ligadas a una función opcional desaparecen si está apagada.
    const nav = (section === "admin" ? adminNav : section === "plataforma" ? plataformaNav : driverNav)
        .filter((item) => !item[2] || user.features[item[2] as keyof typeof user.features]);
    const showBottomNav = nav.length > 1;

    return (
        <div className="flex min-h-screen flex-col">
            <header className="sticky top-0 z-50 border-b border-ruo-950/40 bg-ruo-900/85 shadow-lg shadow-ruo-950/25 backdrop-blur-xl backdrop-saturate-150">
                <div className="flex h-14 items-center justify-between px-4 sm:px-10">
                    <Link href="/"><Logo size={24} light /></Link>
                    <div className="flex items-center gap-1 sm:gap-3">
                        {/* Nav inline solo en desktop */}
                        <nav className="hidden items-center gap-0.5 sm:flex">
                            <NavLinks items={nav} />
                        </nav>
                        {section === "admin" && <NotifyBell />}
                        {section === "admin" && (
                            <Link href="/admin/config" aria-label="Configuración" title="Configuración"
                                className="rounded-full p-2 text-ruo-100/75 transition-colors hover:bg-white/10 hover:text-white">
                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                                    <circle cx="12" cy="12" r="3" />
                                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                                </svg>
                            </Link>
                        )}
                        <span className="hidden text-xs text-ruo-200/60 sm:inline">{user.name}</span>
                    </div>
                </div>
            </header>
            <main className={`mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:py-8 ${showBottomNav ? "pb-24" : ""}`}>
                {section !== "plataforma" && (
                    <div className="mb-4">
                        <PushSubscribe
                            vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY}
                            hint={section === "chofer"
                                ? "Activar avisos: entérate cuando te asignen la ruta del día"
                                : "Activar avisos: entregas completadas y fallas en tiempo real"}
                        />
                    </div>
                )}
                {children}
            </main>
            {showBottomNav && <BottomNav items={nav} />}
        </div>
    );
}
