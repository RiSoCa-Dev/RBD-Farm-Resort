"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, CameraOff, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { haptic } from "@/lib/haptics";

/** The check-in token from a voucher QR code, or null for any other code. */
export function tokenFrom(text: string): string | null {
  const token = /[?&]c=([0-9a-f]{48})(?:&|$)/.exec(text)?.[1] ?? text.trim();
  return /^[0-9a-f]{48}$/.test(token) ? token : null;
}

type Detect = (video: HTMLVideoElement) => Promise<string | null>;

/** Uses the browser's own detector when there is one, and a small library otherwise (iPhone, Firefox). */
async function makeDetector(): Promise<Detect> {
  const Native = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> }; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (Native && (await Native.getSupportedFormats().catch(() => [] as string[])).includes("qr_code")) {
    const detector = new Native({ formats: ["qr_code"] });
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height)?.data ?? null;
  };
}

export function CheckinScanner({ reference }: { reference: string }) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"off" | "starting" | "on">("off");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (state === "off") return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
        const el = video.current;
        if (stopped || !el) return stream.getTracks().forEach((t) => t.stop());
        el.srcObject = stream;
        await el.play();
        const detect = await makeDetector();
        if (stopped) return;
        setState("on");
        const tick = async () => {
          if (stopped) return;
          const text = el.readyState >= 2 ? await detect(el).catch(() => null) : null;
          if (stopped) return;
          if (text) {
            const token = tokenFrom(text);
            if (token) {
              haptic();
              setState("off");
              router.push(`/admin/check-in?c=${token}`);
              return;
            }
            setMessage("That QR code isn't an RBD voucher.");
          }
          timer = setTimeout(tick, 180);
        };
        void tick();
      } catch (e) {
        if (stopped) return;
        setMessage((e as Error).name === "NotAllowedError" ? "Camera access is blocked. Allow it in your browser settings, or type the reference below." : "No camera is available. Type the reference below.");
        setState("off");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // Starts when the camera is switched on, and stops when it is switched off.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state === "off", router]);

  return (
    <div className="space-y-4">
      {state === "off" ? (
        <Button size="lg" className="w-full" onClick={() => { setMessage(""); setState("starting"); }}>
          <Camera /> Scan voucher
        </Button>
      ) : (
        <div className="relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-2xl bg-midnight">
          <video ref={video} muted playsInline className="size-full object-cover" aria-label="Camera view" />
          <div className="pointer-events-none absolute inset-[16%] rounded-2xl border-4 border-champagne/90" aria-hidden="true" />
          {state === "starting" ? <Loader2 className="absolute inset-0 m-auto size-8 animate-spin text-white" /> : null}
          <Button size="sm" variant="outline" className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-white" onClick={() => setState("off")}><CameraOff /> Stop</Button>
        </div>
      )}
      <p role="status" className="text-sm font-medium text-danger empty:hidden">{message}</p>
      <form action="/admin/check-in" className="flex items-end gap-2">
        <label className="flex-1 text-sm font-semibold text-forest">
          Or type the booking reference
          <Input name="ref" key={reference} defaultValue={reference} placeholder="RBD-2026-000001" autoCapitalize="characters" autoComplete="off" spellCheck={false} required className="mt-1.5 font-normal" />
        </label>
        <Button type="submit" variant="outline"><Search /> Find</Button>
      </form>
    </div>
  );
}
