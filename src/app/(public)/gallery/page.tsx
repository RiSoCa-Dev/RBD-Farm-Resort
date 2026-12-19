import type { Metadata } from "next";
import { PageHero } from "@/components/public/section";
import { GalleryGrid } from "@/components/public/gallery-grid";
import { getGallery } from "@/server/public-data";

export const metadata: Metadata = { title: "Gallery", description: "Photos of the pools, cottages and grounds at RBD Farms." };

export default async function GalleryPage() {
  const { albums, images } = await getGallery();
  return (
    <>
      <PageHero eyebrow="Gallery" title="Moments at RBD Farms" description="Take a look around our pools, cottages and grounds." />
      <div className="container-page py-12">
        <GalleryGrid albums={albums} images={images} />
      </div>
    </>
  );
}
