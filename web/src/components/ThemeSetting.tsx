"use client";

/**
 * Fila de apariencia para Config. El estado del switch lo refleja el CSS según
 * la clase .dark del <html> — no hace falta estado en React.
 */
export function ThemeSetting() {
    const toggle = () => {
        const next = !document.documentElement.classList.contains("dark");
        document.documentElement.classList.toggle("dark", next);
        try {
            localStorage.setItem("ruo-theme", next ? "dark" : "light");
        } catch { /* modo invitado sin storage */ }
    };

    return (
        <button
            type="button"
            onClick={toggle}
            className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/60 bg-white/40 px-4 py-3 text-left shadow-sm transition-all hover:bg-white/70"
        >
            <span>
                <span className="block text-sm font-semibold">Modo oscuro</span>
                <span className="block text-xs text-neutral-500">
                    Vidrio oscuro para la noche o para gustos premium. Se recuerda en este dispositivo.
                </span>
            </span>
            <span className="theme-switch" aria-hidden="true" />
        </button>
    );
}
