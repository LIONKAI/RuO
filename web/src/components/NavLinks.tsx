"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Enlaces de navegación con indicador de sección activa (pill teal). */
export function NavLinks({ items, mobile = false }: { items: readonly (readonly string[])[]; mobile?: boolean }) {
    const pathname = usePathname();
    const base = mobile
        ? "rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition-colors"
        : "rounded-full px-3 py-1.5 text-sm transition-colors";
    const activeCls = "bg-white/15 font-semibold text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.3)]";
    const idleCls = "text-ruo-100/75 hover:bg-white/10 hover:text-white";
    return (
        <>
            {items.map(([href, label]) => {
                const isSectionRoot = href === "/admin" || href === "/chofer" || href === "/plataforma";
                const active = pathname === href || (!isSectionRoot && pathname.startsWith(`${href}/`));
                return (
                    <Link
                        key={href}
                        href={href}
                        aria-current={active ? "page" : undefined}
                        className={`${base} ${active ? activeCls : idleCls}`}
                    >
                        {label}
                    </Link>
                );
            })}
        </>
    );
}
