export function Logo({ size = 22, light = false }: { size?: number; light?: boolean }) {
    return (
        <span
            className={`font-display leading-none font-extrabold tracking-tight ${light ? "text-white" : "text-neutral-900"}`}
            style={{ fontSize: size }}
        >
            Ru<span className={light ? "text-ruo-300" : "text-ruo-600"}>O</span>
        </span>
    );
}
