"use client";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="grid min-h-[50vh] place-items-center text-center">
      <div>
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-danger-50 text-danger">
          <AlertTriangle className="size-7" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-navy">Something went wrong loading this page</h1>
        <p className="mt-1 text-sm text-slate">Your data is safe. Try again, or reload the page.</p>
        <Button onClick={reset} className="mt-5">Try again</Button>
      </div>
    </div>
  );
}
