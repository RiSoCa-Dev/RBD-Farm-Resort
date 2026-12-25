import Image, { type ImageProps } from "next/image";
import { picture } from "@/lib/resort-layout";

/**
 * next/image wrapper: optimizes Supabase Storage images, and serves local
 * SVG illustrations or local-development storage URLs without optimization.
 */
export function ResortImage({ src, alt, ...props }: Omit<ImageProps, "src"> & { src: string | null | undefined }) {
  const url = src || "/images/facilities/resort.webp";
  const unoptimized = url.endsWith(".svg") || /^https?:\/\/(localhost|127\.0\.0\.1)/.test(url);
  return <Image src={picture(url)} alt={alt} unoptimized={unoptimized} {...props} />;
}
