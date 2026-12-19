import type { Metadata } from "next";
import { PageHero, Section } from "@/components/public/section";
import { PoolCard } from "@/components/public/pool-card";
import { getPublishedPools } from "@/server/public-data";
import { upcomingOpenDays } from "@/server/availability";

export const metadata: Metadata = { title: "Pools", description: "Compare our private pools by size, capacity, depth and price." };

export default async function PoolsPage() {
  const [pools, openDays] = await Promise.all([getPublishedPools(), upcomingOpenDays(7)]);
  return (
    <>
      <PageHero eyebrow="Our pools" title="Find your perfect pool" description="Each pool is reserved exclusively for your group. Prices are per booking." />
      <Section title="All pools" className="pt-8 sm:pt-12">
        {pools.length ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {pools.map((pool) => (
              <PoolCard key={pool.id} pool={pool} availability={openDays[pool.id]} />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl bg-pale p-8 text-center text-slate">Pool listings are being finalised. Please check back soon.</p>
        )}
      </Section>
    </>
  );
}
