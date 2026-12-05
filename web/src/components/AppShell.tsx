import Link from "next/link";
import { Logo } from "./Logo";
import { NavLinks } from "./NavLinks";
import { NotifyBell } from "./NotifyBell";
import { ThemeToggle } from "./ThemeToggle";
import { BottomNav } from "./BottomNav";
import { PushSubscribe } from "./PushSubscribe";
import { type SessionUser } from "@/lib/supabase";

const adminNav = [
    ["/admin", "Panel"],
    ["/admin/pedidos", "Pedidos"],
    ["/admin/clientes", "Clientes", "recurring"],
    ["/admin/vehiculos", "Logística"],
    ["/admin/resumen", "Resumen"],
    ["/admin/config", "Config"],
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
                        <ThemeToggle />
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
