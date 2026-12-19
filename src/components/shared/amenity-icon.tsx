import { Bath, Car, ShowerHead, Sparkles, Tent, Trees, Utensils, Waves, Wifi, Music, Flame, Baby, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  waves: Waves,
  tent: Tent,
  car: Car,
  "shower-head": ShowerHead,
  bath: Bath,
  utensils: Utensils,
  trees: Trees,
  wifi: Wifi,
  music: Music,
  flame: Flame,
  baby: Baby,
  sparkles: Sparkles,
};

export const AMENITY_ICON_NAMES = Object.keys(ICONS);

export function AmenityIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Sparkles;
  return <Icon className={className} aria-hidden="true" />;
}
