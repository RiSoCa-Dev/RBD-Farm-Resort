"use client";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RetryButton() {
  // A full page load on purpose: the router may be out of date after being offline.
  // The offline page is shown at the address the visitor asked for, so a reload retries that page.
  const retry = () => {
    if (location.pathname !== "/offline") return location.reload();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    location.assign("/");
  };
  return (
    <Button variant="book" size="lg" className="mt-8" onClick={retry}>
      <RotateCw /> Try again
    </Button>
  );
}
