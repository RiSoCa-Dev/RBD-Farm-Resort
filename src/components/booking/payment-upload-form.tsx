"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Copy, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { ResortImage } from "@/components/shared/resort-image";
import { PAYMENT_METHOD, peso } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

export interface PayTarget {
  method: "gcash" | "maya" | "bank_transfer";
  account_name: string;
  account_number: string;
  bank_name?: string;
  qr_image_url: string | null;
}

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

/** Where to send the money, then the form to submit the receipt for checking. */
export function PaymentPanel({
  reference,
  token,
  depositDue,
  balance,
  allowFull,
  targets,
  note,
  preferred,
}: {
  reference: string;
  token?: string;
  depositDue: number;
  balance: number;
  allowFull: boolean;
  targets: PayTarget[];
  note: string;
  preferred: string | null;
}) {
  const router = useRouter();
  const [method, setMethod] = useState(targets.find((t) => t.method === preferred)?.method ?? targets[0].method);
  const target = targets.find((t) => t.method === method)!;
  const options = [
    depositDue > 0 ? { kind: "reservation_fee", label: "Deposit", amount: depositDue } : null,
    allowFull && balance > depositDue ? { kind: depositDue > 0 ? "full" : "balance", label: depositDue > 0 ? "Full amount" : "Remaining balance", amount: balance } : null,
  ].filter(Boolean) as { kind: string; label: string; amount: number }[];
  const [choice, setChoice] = useState(0);
  const option = options[Math.min(choice, options.length - 1)] ?? { kind: "balance", label: "Remaining balance", amount: balance };
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    haptic();
    try {
      await navigator.clipboard.writeText(target.account_number.replace(/\s/g, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Copying isn't allowed here. Press and hold the number instead.");
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const local: Record<string, string> = {};
    const file = fd.get("proof");
    if (String(fd.get("externalReference") ?? "").trim().length < 4) local.externalReference = "Enter the reference number from your receipt.";
    if (!(file instanceof File) || !file.size) local.proof = "Choose a screenshot or PDF of your receipt.";
    else if (file.size > MAX_BYTES) local.proof = "That file is over 5 MB. Choose a smaller one.";
    else if (!TYPES.includes(file.type)) local.proof = "Use a JPG, PNG, WebP or PDF file.";
    setErrors(local);
    setError(null);
    if (Object.keys(local).length) return haptic("error");
    fd.set("kind", option.kind);
    fd.set("method", method);
    fd.set("amount", option.amount.toFixed(2));
    if (token) fd.set("token", token);
    setBusy(true);
    try {
      const res = await fetch(`/api/bookings/${reference}/payments`, { method: "POST", body: fd });
      const json = (await res.json()) as { error?: string; fields?: Record<string, string> };
      if (!res.ok) {
        setError(json.error ?? "The upload didn't go through. Please try again.");
        if (json.fields) setErrors(json.fields);
        haptic("error");
        return;
      }
      haptic("success");
      toast.success("Receipt sent. We'll check it and update your booking.");
      form.reset();
      router.refresh();
    } catch {
      setError("The connection dropped before your receipt was sent. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="no-print">
      <CardHeader title={depositDue > 0 ? "Send your deposit" : "Pay your balance"} />
      <CardBody className="space-y-5">
        {targets.length > 1 ? (
          <div className="flex gap-1 rounded-full bg-mist p-1" role="radiogroup" aria-label="Send with">
            {targets.map((t) => (
              <button key={t.method} type="button" role="radio" aria-checked={t.method === method} onClick={() => setMethod(t.method)} className={cn("min-h-10 flex-1 rounded-full px-3 text-sm font-semibold transition-colors", t.method === method ? "bg-white text-forest shadow-soft" : "text-slate")}>
                {PAYMENT_METHOD[t.method]}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-ivory p-4">
          {target.qr_image_url ? <ResortImage src={target.qr_image_url} alt={`${PAYMENT_METHOD[method]} QR code`} width={132} height={132} className="rounded-xl bg-white object-contain p-1" /> : null}
          <div className="min-w-0 flex-1 text-sm">
            <p className="text-slate">{target.bank_name || PAYMENT_METHOD[method]}</p>
            <p className="font-semibold text-forest">{target.account_name}</p>
            <p className="mt-1 flex items-center gap-2">
              <span className="break-all font-mono text-lg font-semibold text-forest">{target.account_number}</span>
              <button type="button" onClick={copy} aria-label="Copy account number" className="grid size-11 shrink-0 place-items-center rounded-full text-palm hover:bg-white">
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            </p>
          </div>
        </div>
        {note ? <p className="whitespace-pre-line text-sm text-slate">{note}</p> : null}
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-forest">Amount to send</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(options.length ? options : [option]).map((o, i) => (
                <label key={o.kind} className={cn("flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border-2 px-4 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-aqua-700", option.kind === o.kind ? "border-forest bg-palm/5" : "border-line")}>
                  <input type="radio" name="_kind" className="sr-only" checked={option.kind === o.kind} onChange={() => setChoice(i)} />
                  <span className="text-sm text-slate">{o.label}</span>
                  <span className="font-semibold tabular-nums text-forest">{peso(o.amount)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Reference number" htmlFor="pay-ref" error={errors.externalReference} hint="From your payment receipt">
            <Input id="pay-ref" name="externalReference" autoComplete="off" maxLength={80} aria-invalid={Boolean(errors.externalReference)} />
          </Field>
          <Field label="Receipt" htmlFor="pay-proof" error={errors.proof} hint="Screenshot or PDF, up to 5 MB">
            <Input id="pay-proof" name="proof" type="file" accept={TYPES.join(",")} aria-invalid={Boolean(errors.proof)} className="h-auto py-2 file:mr-3 file:h-9 file:rounded-full file:border-0 file:bg-ivory file:px-4 file:text-sm file:font-semibold file:text-palm sm:h-auto" />
          </Field>
          {error ? <p role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-sm font-medium text-danger">{error}</p> : null}
          <Button type="submit" variant="book" size="lg" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Upload />} {busy ? "Sending" : "Submit receipt"}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
