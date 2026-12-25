import type { Metadata, Viewport } from "next";
import { Figtree, Marcellus } from "next/font/google";
import { Toaster } from "sonner";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { publicEnv } from "@/lib/env";
import "./globals.css";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });
const marcellus = Marcellus({ subsets: ["latin"], weight: "400", variable: "--font-marcellus", display: "swap" });

const NAME = "RBD Farm and Resort";
const DESCRIPTION = "Swim, stay and celebrate at RBD Farm and Resort. Explore the grounds in 3D, check live availability and book your visit online.";

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.siteUrl),
  applicationName: NAME,
  title: { default: `${NAME} | Your escape into nature`, template: `%s | ${NAME}` },
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: NAME, title: NAME, description: DESCRIPTION, locale: "en_PH", images: [{ url: "/images/og.jpg", width: 1200, height: 630, alt: "3D concept view of RBD Farm and Resort" }] },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "RBD Resort", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192" }], apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { themeColor: "#0A1713", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html data-scroll-behavior="smooth" lang="en" className={`${figtree.variable} ${marcellus.variable}`}>
      <body>
        {children}
        <RegisterServiceWorker />
        <Toaster position="top-center" richColors closeButton toastOptions={{ style: { fontFamily: "var(--font-figtree)" } }} />
      </body>
    </html>
  );
}
