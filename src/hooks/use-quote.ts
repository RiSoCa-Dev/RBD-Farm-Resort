"use client";
import { useEffect, useState } from "react";
import type { Quote, Selection } from "@/types";

export interface QuoteState {
  quote: Quote | null;
  error: string | null;
  loading: boolean;
}

const sameFacility = (a: string | undefined, b: string) => Boolean(a) && JSON.parse(a!)[0] === JSON.parse(b)[0];

/** Live price from the server for the current selection. Results for an older selection are ignored. */
export function useQuote(facilityId: string | undefined, selection: Selection | null, staff = false, editing?: string): QuoteState {
  const key = facilityId && selection ? JSON.stringify([facilityId, selection, staff, editing ?? null]) : null;
  const [result, setResult] = useState<{ key: string; quote: Quote | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      // Keep the last figures next to the message, but only for the same facility.
      const fail = (error: string) => setResult((prev) => ({ key, quote: sameFacility(prev?.key, key) ? (prev?.quote ?? null) : null, error }));
      const [facility, sel, isStaff, bookingId] = JSON.parse(key) as [string, Selection, boolean, string | null];
      fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facilityId: facility, selection: sel, staff: isStaff, editing: bookingId }),
        signal: controller.signal,
      })
        .then(async (res) => {
          const json = (await res.json()) as Quote & { error?: string };
          if (res.ok) setResult({ key, quote: json, error: json.available ? null : (json.unavailable_reason ?? "That time is no longer available.") });
          else fail(json.error ?? "We couldn't get the price.");
        })
        .catch((e: unknown) => {
          if ((e as Error).name !== "AbortError") fail("You seem to be offline. Reconnect to see the price.");
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  const current = result?.key === key ? result : null;
  // Keep the last figures on screen while a new quote loads, so the summary doesn't flicker.
  return { quote: current?.quote ?? (key && sameFacility(result?.key, key) ? (result?.quote ?? null) : null), error: current?.error ?? null, loading: Boolean(key) && !current };
}
