"use client";
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { ResortExplorer, type ExplorerFacility } from "@/components/resort3d/resort-explorer";
import { Button } from "@/components/ui/button";

/** Full-screen opening: the live 3D resort behind the name and the two main actions. */
export function HomeHero({ name, heading, description, facilities, provisional }: { name: string; heading: string; description: string; facilities: ExplorerFacility[]; provisional: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="relative isolate h-[100svh] min-h-[620px] overflow-hidden bg-midnight">
      <ResortExplorer mode="hero" facilities={facilities} provisional={provisional} onSelectedChange={(s) => setBusy(Boolean(s))} />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-midnight/60 to-transparent" aria-hidden="true" />
      <AnimatePresence initial={false}>
        {!busy ? (
          <motion.div key="copy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} className="pointer-events-none absolute inset-0">
            <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-midnight via-midnight/70 to-transparent lg:h-full lg:w-3/5 lg:bg-gradient-to-r lg:from-midnight/85 lg:via-midnight/45" aria-hidden="true" />
            <div className="container-page absolute inset-x-0 bottom-[calc(var(--nav-h)+1.75rem)] lg:bottom-24">
              <div className="animate-fade-up">
                <h1 className="max-w-[12ch] font-display text-[2.6rem] uppercase leading-[1.02] tracking-[0.02em] text-ivory sm:text-6xl lg:text-7xl">{name}</h1>
                <p className="mt-3 font-display text-2xl text-champagne sm:text-3xl">{heading}</p>
                <p className="mt-2 max-w-md text-base text-ivory/85 sm:text-lg">{description}</p>
                <div className="pointer-events-auto mt-6 flex w-fit max-w-full flex-col gap-2.5 max-sm:w-full sm:flex-row">
                  <Button asChild variant="book" size="lg" className="uppercase tracking-wide">
                    <Link href="/explore">Explore the resort <ArrowRight /></Link>
                  </Button>
                  <Button asChild variant="glass" size="lg" className="uppercase tracking-wide">
                    <Link href="/book">Book your visit</Link>
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
