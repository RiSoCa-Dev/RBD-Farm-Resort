"use client";
import { useRouter } from "next/navigation";
import { ResortMap } from "@/components/resort3d/resort-map";

/** Tappable site map that opens the chosen area in the 3D view. */
export function MapPreview() {
  const router = useRouter();
  return <ResortMap selected={null} onSelect={(slug) => router.push(`/explore?facility=${slug}`)} className="size-full" />;
}
