import type { Metadata } from "next";
import { PageHero } from "@/components/public/section";
import { GalleryGrid } from "@/components/public/gallery-grid";
import { getGallery } from "@/server/public-data";

export const metadata: Metadata = { title: "Gallery", description: "Photos and videos of the pools, room, event area and grounds at RBD Farm and Resort.", alternates: { canonical: "/gallery" } };

export default async function GalleryPage() {
  const { albums, images } = await getGallery();
  return (
    <>
      <PageHero title="A look around" description="The pools, the room, the pavilion and the green in between." />
      <div className="container-page pb-20">
        <GalleryGrid albums={albums} images={images} />
      </div>
    </>
  );
}
