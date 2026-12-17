import type { Metadata, Viewport } from "next";

import { PwaRegister } from "@/components/pwa-register";

import "./globals.css";

export const metadata: Metadata = {
  applicationName: "ChromaLens",
  title: "ChromaLens — Real-time camera color picker",
  description:
    "Local-first color picker that reads the apparent color of a surface with your camera and shows a live HEX, RGB and HSL value.",
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "ChromaLens",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#050816",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#050816] font-sans text-slate-100 antialiased">
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
