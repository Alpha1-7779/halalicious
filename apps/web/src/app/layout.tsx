import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Halalicious Meats — Meat on Wheels",
  description:
    "Fresh Zabiha Halal goat, lamb and chicken from our truck across the Phoenix area. Order ahead for pickup.",
};

export const viewport: Viewport = {
  themeColor: "#14361f",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
