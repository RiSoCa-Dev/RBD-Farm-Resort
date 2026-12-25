import type { Metadata } from "next";
import { ResortExplorer } from "@/components/resort3d/resort-explorer";
import { getPublicSettings } from "@/lib/settings";
import { firstParam } from "@/lib/utils";
import { explorerData } from "@/server/explorer";

export const metadata: Metadata = {
  title: "Explore the resort in 3D",
  description: "Walk around RBD Farm and Resort in 3D. See the pools, room, event area and fishpond, then book the one you like.",
  alternates: { canonical: "/explore" },
};

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const [facilities, settings] = await Promise.all([explorerData(), getPublicSettings()]);
  return (
    <div className="relative h-[calc(100dvh-4rem-env(safe-area-inset-top)-var(--nav-h))] min-h-[420px] lg:h-[calc(100dvh-5rem)]">
      <h1 className="sr-only">Explore the resort</h1>
      <ResortExplorer mode="explore" facilities={facilities} initial={firstParam(sp.facility)} provisional={settings.provisionalRates} />
    </div>
  );
}
