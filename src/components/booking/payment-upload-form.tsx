"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { peso } from "@/lib/format";
import { toast } from "sonner";

export function PaymentUploadForm({
  reference,
  token,
  feeDue,
  balance,
  allowFull,
}: {
  reference: string;
  token?: string;
  feeDue: number;
  balance: number;
  allowFull: boolean;
}) {
  const router = useRouter();
  const options = [
    feeDue > 0 ? { kind: "reservation_fee", label: `Reservation fee (${peso(feeDue)})`, amount: feeDue } : null,
    allowFull && balance > 0 ? { kind: balance === feeDue ? "full" : "balance", label: `${feeDue > 0 ? "Full amount" : "Remaining balance"} (${peso(balance)})`, amount: balance } : null,
    { kind: "partial", label: "Other amount", amount: null },
  ].filter(Boolean) as { kind: string; label: string; amount: number | null }[];

  const [choice, setChoice] = useState(0);
  const [amount, setAmount] = useState(options[0]?.amount?.toFixed(2) ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    const fd = new FormData(e.currentTarget);
    fd.set("kind", options[choice].kind);
    fd.set("method", "gcash");
    if (token) fd.set("token", token);
    try {
      const res = await fetch(`/api/bookings/${reference}/payments`, { method: "POST", body: fd });
      const json = (await res.json()) as { reference?: string; error?: string; fields?: Record<string, string> };
      if (!res.ok) {
        setError(json.error ?? "Upload failed.");
        if (json.fields) setErrors(json.fields);
        return;
      }
      toast.success("Payment submitted. We'll verify it shortly.");
      (e.target as HTMLFormElement).reset();
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="What are you paying?" htmlFor="pay-kind" className="sm:col-span-2">
        <Select
          id="pay-kind"
          value={choice}
          onChange={(e) => {
            const i = Number(e.target.value);
            setChoice(i);
            setAmount(options[i].amount?.toFixed(2) ?? "");
          }}
        >
          {options.map((o, i) => (
            <option key={o.kind + i} value={i}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Amount sent (₱)" htmlFor="pay-amount" error={errors.amount}>
        <Input
          id="pay-amount"
          name="amount"
          inputMode="decimal"
          value={amount}
          readOnly={options[choice].amount !== null}
          onChange={(e) => setAmount(e.target.value)}
          aria-invalid={Boolean(errors.amount)}
        />
      </Field>
      <Field label="GCash reference number" htmlFor="pay-ref" error={errors.externalReference} hint="13-digit reference from your GCash receipt">
        <Input id="pay-ref" name="externalReference" autoComplete="off" required aria-invalid={Boolean(errors.externalReference)} />
      </Field>
      <Field label="Proof of payment" htmlFor="pay-proof" error={errors.proof} hint="Screenshot (JPG, PNG, WebP) or PDF, up to 5 MB" className="sm:col-span-2">
        <Input id="pay-proof" name="proof" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required className="h-auto py-2 file:mr-3 file:rounded-full file:border-0 file:bg-pale file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-royal" />
      </Field>
      {error ? <p role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-sm font-medium text-danger sm:col-span-2">{error}</p> : null}
      <div className="sm:col-span-2">
        <Button type="submit" variant="book" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Upload />} {busy ? "Uploading…" : "Submit payment"}
        </Button>
      </div>
    </form>
  );
}
