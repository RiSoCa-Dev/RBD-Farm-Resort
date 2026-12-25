import type { Metadata } from "next";
import { Logo } from "@/components/shared/logo";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = { title: "You're offline", robots: { index: false } };
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="relative grid min-h-dvh items-end bg-midnight text-ivory">
      {/* eslint-disable-next-line @next/next/no-img-element -- must match the exact file kept by the service worker */}
      <img src="/images/facilities/sunset.webp" alt="" className="absolute inset-0 size-full object-cover opacity-45" />
      <div className="absolute inset-0 bg-gradient-to-t from-midnight to-transparent" aria-hidden="true" />
      <div className="relative w-full max-w-xl px-6 pb-[calc(3rem+env(safe-area-inset-bottom))] sm:px-12">
        <Logo name="RBD Farm and Resort" inverted />
        <h1 className="mt-8 text-5xl">You&apos;re offline</h1>
        <p className="mt-3 text-lg text-ivory/80">Reconnect to see live availability or open your booking. We never send a booking while you&apos;re offline, so nothing was charged or reserved.</p>
        <RetryButton />
      </div>
    </main>
  );
}
