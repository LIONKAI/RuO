/**
 * Ayuda emergente: circulito "?" que muestra el comentario al pasar el cursor
 * (desktop) o al tocarlo (móvil, vía foco). CSS puro — funciona dentro de
 * server components. Usar solo para lo no evidente: si la interfaz necesita
 * muchos tips, el problema es la interfaz.
 */
export function Tip({ text, align = "center" }: { text: string; align?: "center" | "left" | "right" }) {
    const position = align === "left"
        ? "left-0"
        : align === "right"
            ? "right-0"
            : "left-1/2 -translate-x-1/2";
    return (
        <span className="group relative inline-flex align-middle">
            <button
                type="button"
                aria-label={`Ayuda: ${text}`}
                className="ml-1 flex size-4 cursor-help items-center justify-center rounded-full border border-neutral-300 text-[9px] font-bold text-neutral-400 transition-colors hover:border-ruo-400 hover:text-ruo-600"
            >?</button>
            <span
                role="tooltip"
                className={`pointer-events-none invisible absolute top-full z-40 mt-1.5 w-52 rounded-xl bg-onyx-950/95 px-3 py-2 text-[11px] font-normal normal-case leading-snug tracking-normal text-white opacity-0 shadow-xl transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 ${position}`}
            >
                {text}
            </span>
        </span>
    );
}
