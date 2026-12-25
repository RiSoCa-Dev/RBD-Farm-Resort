import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { publicEnv } from "@/lib/env";
import { isBookable } from "@/lib/facilities";
import { getPublishedPools } from "@/server/public-data";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const facilities = (await getPublishedPools()).filter(isBookable);
  const page = (path: string, priority: number) => ({ url: `${publicEnv.siteUrl}${path}`, priority });
  return [
    page("/", 1),
    page("/explore", 0.9),
    page("/book", 0.9),
    page("/facilities", 0.8),
    ...facilities.map((f) => page(`/facilities/${f.slug}`, 0.8)),
    page("/gallery", 0.6),
    page("/contact", 0.6),
    page("/how-to-book", 0.5),
    page("/policies", 0.3),
  ];
}
