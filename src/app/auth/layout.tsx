import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { ResortImage } from "@/components/shared/resort-image";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden lg:block">
        <ResortImage src="/images/hero.svg" alt="" fill sizes="50vw" className="object-cover" priority />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-950/80 to-navy/20" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="font-display text-4xl font-semibold">Your perfect getaway awaits.</p>
          <p className="mt-2 text-white/80">Private pools, open skies and time together.</p>
        </div>
      </div>
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="self-start">
          <Logo name="RBD Farms Resort & Leisure" />
        </Link>
        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</main>
      </div>
    </div>
  );
}
