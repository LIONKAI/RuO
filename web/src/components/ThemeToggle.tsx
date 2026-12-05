"use client";

/**
 * Alterna modo claro/oscuro. Persiste en localStorage (`ruo-theme`); el script
 * inline del layout aplica la clase antes del primer pintado. Los íconos se
 * muestran/ocultan por CSS según .dark, así el botón no necesita estado.
 */
export function ThemeToggle() {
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
            aria-label="Cambiar entre modo claro y oscuro"
            title="Cambiar tema"
            className="rounded-full p-2 text-ruo-100/75 transition-colors hover:bg-white/10 hover:text-white"
        >
            {/* Sol: solo visible en modo oscuro (invita a volver al claro) */}
            <svg className="theme-icon-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" /><path d="M20 12h2" /><path d="m6.34 17.66-1.41 1.41" /><path d="m19.07 4.93-1.41 1.41" />
            </svg>
            {/* Luna: solo visible en modo claro */}
            <svg className="theme-icon-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
        </button>
    );
}
