import type { Metadata, Viewport } from "next";
import { Archivo, Source_Sans_3 } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  weight: ["700", "900"],
  variable: "--font-archivo",
  display: "swap",
});

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-sans",
  display: "swap",
});

export const metadata: Metadata = {
  icons: { icon: { url: "/brand/favicon.png", type: "image/png" } },
  title: "Halalicious Meats — Meat on Wheels",
  description:
    "Fresh Zabiha Halal goat, lamb and chicken from our truck across the Phoenix area. Order ahead for pickup.",
};

export const viewport: Viewport = {
  themeColor: "#361e14",
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${sourceSans.variable}`}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
