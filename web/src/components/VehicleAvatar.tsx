/** Íconos de tipo de vehículo — línea simple estilo sistema. */
const PATHS: Record<string, React.ReactNode> = {
    auto: (
        <>
            <path d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11" />
            <path d="M3 16v-3a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3" />
            <path d="M5 16h14v2a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H8v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-2Z" />
            <circle cx="7.5" cy="13.5" r="0.6" fill="currentColor" />
            <circle cx="16.5" cy="13.5" r="0.6" fill="currentColor" />
        </>
    ),
    camioneta: (
        <>
            <path d="M3 15V9a2 2 0 0 1 2-2h5l4 4h5a2 2 0 0 1 2 2v2" />
            <path d="M3 15h18v2a1 1 0 0 1-1 1h-1.5a1 1 0 0 1-1-1v-1h-11v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2Z" />
            <path d="M10 7v4" />
            <circle cx="7" cy="15" r="1.4" />
            <circle cx="17" cy="15" r="1.4" />
        </>
    ),
    camion: (
        <>
            <path d="M2 7a2 2 0 0 1 2-2h9v10H4a2 2 0 0 1-2-2V7Z" />
            <path d="M13 8h4l3 3v4h-7" />
            <circle cx="7" cy="17" r="1.5" />
            <circle cx="16.5" cy="17" r="1.5" />
        </>
    ),
    moto: (
        <>
            <circle cx="5.5" cy="16" r="2.5" />
            <circle cx="18.5" cy="16" r="2.5" />
            <path d="M5.5 16 9 10h4l2 6" />
            <path d="M13 10l2-3h3" />
            <path d="M9 10 8 7H5.5" />
        </>
    ),
    furgon: (
        <>
            <path d="M2 8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7H4a2 2 0 0 1-2-2V8Z" />
            <path d="M14 9h3.5l2.5 3v3h-6" />
            <circle cx="7" cy="16.5" r="1.5" />
            <circle cx="16.5" cy="16.5" r="1.5" />
        </>
    ),
};

/** Avatar del tipo de vehículo para el panel y las tarjetas de logística. */
export function VehicleAvatar({ type, size = 34, className = "" }: { type: string; size?: number; className?: string }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={className}
            aria-hidden="true"
        >
            {PATHS[type] ?? PATHS.camioneta}
        </svg>
    );
}
