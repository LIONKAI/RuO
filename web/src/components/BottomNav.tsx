"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ICONS: Record<string, React.ReactNode> = {
    "/admin/pedidos": (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
            <path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" />
        </svg>
    ),
    "/admin/clientes": (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
    ),
    "/admin/vehiculos": (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" /><path d="M15 18h-5" />
            <path d="M14 9h4l4 4v4a1 1 0 0 1-1 1h-2" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" />
        </svg>
    ),
    "/admin/resumen": (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 3v16a2 2 0 0 0 2 2h16" /><path d="M7 13h3v5H7z" /><path d="M12 9h3v9h-3z" /><path d="M17 5h3v13h-3z" />
        </svg>
    ),
    "/admin/config": (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
    ),
    "/chofer": (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" />
        </svg>
    ),
};

/** La "O" de RuO como ícono del panel principal: de aquí sale toda la información. */
function PanelIcon() {
    return <span className="font-display text-xl leading-none font-extrabold">O</span>;
}

/**
 * Barra de navegación inferior estilo app nativa (solo móvil). Fija, vidrio
 * teal oscuro igual que el header, con ícono + etiqueta y pill activo.
 */
export function BottomNav({ items }: { items: readonly (readonly string[])[] }) {
    const pathname = usePathname();
    return (
        <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-ruo-950/40 bg-ruo-900/85 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_30px_rgb(4_26_24/0.35)] backdrop-blur-xl backdrop-saturate-150 sm:hidden">
            <div className="flex items-stretch justify-around px-1">
                {items.map(([href, label]) => {
                    const isSectionRoot = href === "/admin" || href === "/chofer" || href === "/plataforma";
                    const active = pathname === href || (!isSectionRoot && pathname.startsWith(`${href}/`));
                    return (
                        <Link
                            key={href}
                            href={href}
                            aria-current={active ? "page" : undefined}
                            className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 pt-2 pb-1.5 text-[10px] font-semibold transition-all duration-200 ${active ? "-translate-y-1 text-white" : "text-ruo-100/55 hover:text-ruo-100/85"}`}
                        >
                            <span className={`flex h-8 w-12 items-center justify-center rounded-full transition-all duration-200 ${active ? "bg-white/15 text-ruo-200 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.3),0_4px_12px_rgb(0_0_0/0.3)] scale-105" : ""}`}>
                                {href === "/admin" || href === "/plataforma" ? <PanelIcon /> : ICONS[href] ?? <PanelIcon />}
                            </span>
                            <span className="truncate">{label}</span>
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}
