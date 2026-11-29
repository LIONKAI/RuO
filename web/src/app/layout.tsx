import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { SwRegistrar } from "@/components/SwRegistrar";
import "./globals.css";

const inter = Inter({
    variable: "--font-inter",
    subsets: ["latin"],
    weight: ["400", "500", "600", "700"],
});

const jakarta = Plus_Jakarta_Sans({
    variable: "--font-jakarta",
    subsets: ["latin"],
    weight: ["600", "700", "800"],
});

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    themeColor: "#0d9488",
};

export const metadata: Metadata = {
    title: "RuO · Ruta Óptima",
    description:
        "El administrador carga los destinos del día y RuO genera la ruta más eficiente para cada vehículo. El chofer la sigue en tiempo real desde su teléfono.",
    appleWebApp: {
        capable: true,
        title: "RuO",
        statusBarStyle: "black-translucent",
    },
    icons: {
        apple: "/icon-192.png",
    },
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="es" className={`${inter.variable} ${jakarta.variable} h-full antialiased`}>
            <body className="min-h-full bg-white font-sans text-neutral-900">
                <SwRegistrar />
                {children}
            </body>
        </html>
    );
}
