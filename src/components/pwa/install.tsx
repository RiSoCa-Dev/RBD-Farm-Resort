"use client";
import { useState } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { promptInstall, useInstall } from "./install-prompt";

export function InstallCard({ className }: { className?: string }) {
  const how = useInstall();
  const [open, setOpen] = useState(false);
  if (how === "none") return null;
  const install = async () => {
    if (how === "ios") return setOpen(true);
    await promptInstall();
  };
  return (
    <section className={cn("rounded-[2rem] bg-forest p-6 text-ivory", className)}>
      <h2 className="text-2xl">Keep the resort on your phone</h2>
      <p className="mt-1.5 text-ivory/75">Open your voucher in one tap, with no app store needed.</p>
      <Button variant="book" className="mt-5" onClick={install}><Download /> {how === "ios" ? "Add to Home Screen" : "Install the app"}</Button>
      <Sheet open={open} onOpenChange={setOpen} title="Add to your Home Screen" description="It takes a few seconds in Safari.">
        <ol className="space-y-5 text-lg text-ink">
          <li className="flex items-start gap-4"><Share className="mt-0.5 size-6 shrink-0 text-palm" aria-hidden="true" /><span>Tap the <strong>Share</strong> button in the browser bar.</span></li>
          <li className="flex items-start gap-4"><SquarePlus className="mt-0.5 size-6 shrink-0 text-palm" aria-hidden="true" /><span>Scroll down and choose <strong>Add to Home Screen</strong>.</span></li>
          <li className="flex items-start gap-4"><Download className="mt-0.5 size-6 shrink-0 text-palm" aria-hidden="true" /><span>Tap <strong>Add</strong>. The resort icon appears with your other apps.</span></li>
        </ol>
      </Sheet>
    </section>
  );
}
