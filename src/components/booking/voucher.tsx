"use client";
import { useSyncExternalStore } from "react";
import { CalendarPlus, Download, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/shared/logo";
import { haptic } from "@/lib/haptics";

export interface VoucherData {
  reference: string;
  code: string | null;
  resort: string;
  facility: string;
  date: string;
  schedule: string;
  guests: string;
  guest: string;
  status: string;
  confirmed: boolean;
  total: string;
  balance: string;
  /** PNG data URL of the check-in QR code; only present once confirmed. */
  qr: string | null;
  startAt: string;
  endAt: string;
  place: string;
  url: string;
}

const rows = (v: VoucherData): [string, string][] => [
  ["Guest", v.guest],
  ["Date", v.date],
  ["Schedule", v.schedule],
  ["Guests", v.guests],
  ["Total", v.total],
  ["Balance at the resort", v.balance],
];

/** The booking voucher. The QR code is shown only after staff confirm the booking. */
export function Voucher({ v }: { v: VoucherData }) {
  return (
    <section aria-label="Booking voucher" className="print-area overflow-hidden rounded-[1.75rem] bg-forest text-ivory shadow-lift">
      <div className="flex items-center justify-between gap-4 px-6 pb-5 pt-6">
        <div className="flex items-center gap-3">
          <LogoMark />
          <span className="font-display text-lg leading-tight">{v.resort}</span>
        </div>
        <span className={v.confirmed ? "rounded-full bg-champagne px-3 py-1 text-sm font-semibold text-midnight" : "rounded-full border border-ivory/30 px-3 py-1 text-sm font-medium"}>{v.status}</span>
      </div>
      <div className="px-6">
        <p className="font-display text-4xl leading-tight">{v.facility}</p>
        <p className="mt-2 font-mono text-lg tracking-wide text-champagne">{v.reference}</p>
      </div>
      {/* Perforation */}
      <div className="relative my-6 border-t-2 border-dashed border-ivory/25" aria-hidden="true">
        <span className="absolute -left-3 -top-3 size-6 rounded-full bg-paper" />
        <span className="absolute -right-3 -top-3 size-6 rounded-full bg-paper" />
      </div>
      <div className="grid gap-6 px-6 pb-7 sm:grid-cols-[1fr_auto]">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
          {rows(v).map(([k, val]) => (
            <div key={k}>
              <dt className="text-ivory/65">{k}</dt>
              <dd className="mt-0.5 font-semibold">{val}</dd>
            </div>
          ))}
        </dl>
        {v.qr ? (
          <div className="mx-auto w-44 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- inline data URL */}
            <img src={v.qr} alt={`Check-in QR code for ${v.reference}`} width={176} height={176} className="rounded-2xl bg-white p-2" />
            <p className="mt-2 text-sm text-ivory/75">Show this at the gate</p>
          </div>
        ) : (
          <p className="max-w-52 self-center rounded-2xl border border-ivory/20 p-4 text-sm text-ivory/75">Your check-in QR code appears here once the resort confirms your booking.</p>
        )}
      </div>
      {v.code ? (
        <div className="border-t border-ivory/15 bg-midnight/35 px-6 py-4 text-sm">
          <span className="text-ivory/65">Verification code </span>
          <span className="font-mono text-base font-semibold tracking-widest">{v.code}</span>
          <p className="mt-1 text-ivory/65">Keep it with your reference. You need both to open this booking again.</p>
        </div>
      ) : null}
    </section>
  );
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/** Draws the voucher as a picture so it can be saved to the phone and shown offline. */
async function drawVoucher(v: VoucherData): Promise<Blob> {
  const W = 1080;
  const H = v.qr ? 1720 : 1240;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const css = getComputedStyle(document.documentElement);
  const display = css.getPropertyValue("--font-marcellus") || "Georgia, serif";
  const body = css.getPropertyValue("--font-figtree") || "sans-serif";
  await document.fonts.ready;
  g.fillStyle = "#123D30";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "#D9BD82";
  g.lineWidth = 3;
  g.strokeRect(36, 36, W - 72, H - 72);
  g.textAlign = "center";
  g.fillStyle = "#D9BD82";
  g.font = `44px ${display}`;
  g.fillText(v.resort, W / 2, 130, W - 160);
  g.fillStyle = "#F6F4EC";
  g.font = `92px ${display}`;
  g.fillText(v.facility, W / 2, 262, W - 160);
  g.font = `600 48px ${body}`;
  g.fillStyle = "#D9BD82";
  g.fillText(v.reference, W / 2, 346);
  g.font = `500 34px ${body}`;
  g.fillStyle = "#F6F4EC";
  g.fillText(v.status, W / 2, 404);
  g.setLineDash([14, 12]);
  g.strokeStyle = "rgba(246,244,236,.35)";
  g.beginPath();
  g.moveTo(80, 456);
  g.lineTo(W - 80, 456);
  g.stroke();
  g.setLineDash([]);
  let y = 536;
  for (const [k, val] of rows(v)) {
    g.textAlign = "left";
    g.fillStyle = "rgba(246,244,236,.68)";
    g.font = `400 34px ${body}`;
    g.fillText(k, 100, y);
    g.textAlign = "right";
    g.fillStyle = "#F6F4EC";
    g.font = `600 36px ${body}`;
    g.fillText(val, W - 100, y, 620);
    y += 78;
  }
  if (v.qr) {
    const img = await loadImage(v.qr);
    const s = 460;
    g.fillStyle = "#fff";
    g.beginPath();
    g.roundRect((W - s) / 2 - 24, y + 10, s + 48, s + 48, 32);
    g.fill();
    g.imageSmoothingEnabled = false;
    g.drawImage(img, (W - s) / 2, y + 34, s, s);
    y += s + 110;
  } else y += 24;
  g.textAlign = "center";
  g.fillStyle = "#D9BD82";
  g.font = `600 36px ${body}`;
  if (v.code) g.fillText(`Verification code ${v.code}`, W / 2, y + 16);
  g.fillStyle = "rgba(246,244,236,.68)";
  g.font = `400 30px ${body}`;
  g.fillText(v.confirmed ? "Show this voucher at the gate when you arrive." : "This request is not confirmed yet.", W / 2, y + 70, W - 160);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/png"));
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const icsDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");
const icsText = (s: string) => s.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");

function calendarFile(v: VoucherData): Blob {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//RBD Farm and Resort//Booking//EN",
    "BEGIN:VEVENT",
    `UID:${v.reference}@rbd-farm-and-resort`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(v.startAt)}`,
    `DTEND:${icsDate(v.endAt)}`,
    `SUMMARY:${icsText(`${v.facility} at ${v.resort}`)}`,
    `DESCRIPTION:${icsText(`Booking reference ${v.reference}\nStatus: ${v.status}`)}`,
    ...(v.place ? [`LOCATION:${icsText(v.place)}`] : []),
    `STATUS:${v.confirmed ? "CONFIRMED" : "TENTATIVE"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
}

const canShare = () => typeof navigator !== "undefined" && "share" in navigator;

export function VoucherActions({ v }: { v: VoucherData }) {
  const shareable = useSyncExternalStore(() => () => undefined, canShare, () => false);

  async function save() {
    haptic();
    try {
      saveBlob(await drawVoucher(v), `${v.reference}.png`);
      toast.success("Voucher saved.");
    } catch {
      toast.error("We couldn't save the voucher. Take a screenshot instead.");
    }
  }
  async function share() {
    haptic();
    try {
      const file = new File([await drawVoucher(v)], `${v.reference}.png`, { type: "image/png" });
      const text = `${v.facility} at ${v.resort}, ${v.date}. Reference ${v.reference}.`;
      // The picture is shared, never the private link.
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: v.reference, text });
      else await navigator.share({ title: v.reference, text });
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("Sharing didn't work. Save the voucher and send it instead.");
    }
  }

  return (
    <div className="no-print flex flex-wrap gap-2">
      <Button type="button" variant="primary" onClick={save}><Download /> Save voucher</Button>
      {shareable ? <Button type="button" variant="outline" onClick={share}><Share2 /> Share</Button> : null}
      <Button type="button" variant="outline" onClick={() => { haptic(); saveBlob(calendarFile(v), `${v.reference}.ics`); }}>
        <CalendarPlus /> Add to calendar
      </Button>
    </div>
  );
}
