import "server-only";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";

/**
 * Transactional email through Resend's HTTP API, if configured
 * (RESEND_API_KEY + EMAIL_FROM). Every attempt is logged in
 * notification_deliveries with its real outcome: "sent" only when the
 * provider accepted the message, "skipped" when no provider is configured.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: string;
  bookingId?: string;
}

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail(message: EmailMessage): Promise<"sent" | "failed" | "skipped"> {
  let status: "sent" | "failed" | "skipped" = "skipped";
  let providerId: string | null = null;
  let error: string | null = null;

  if (emailConfigured()) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        status = "sent";
        providerId = ((await res.json()) as { id?: string }).id ?? null;
      } else {
        status = "failed";
        error = `HTTP ${res.status}`;
      }
    } catch (e) {
      status = "failed";
      error = e instanceof Error ? e.message.slice(0, 200) : "network error";
    }
  } else {
    error = "Email provider not configured";
  }

  if (isAdminClientConfigured()) {
    await createAdminClient()
      .from("notification_deliveries")
      .insert({
        channel: "email",
        recipient: message.to,
        template: message.template,
        subject: message.subject,
        booking_id: message.bookingId ?? null,
        status,
        provider: emailConfigured() ? "resend" : null,
        provider_message_id: providerId,
        error,
      });
  }
  return status;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function bookingEmail(opts: {
  resortName: string;
  heading: string;
  intro: string;
  rows: [string, string][];
  trackUrl: string;
}): { html: string; text: string } {
  const rows = opts.rows
    .map(([k, v]) => `<tr><td style="padding:6px 12px;color:#718096">${esc(k)}</td><td style="padding:6px 12px;color:#172B43;font-weight:600">${esc(v)}</td></tr>`)
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#EFF6FC;font-family:Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#123B63;padding:20px 24px;color:#fff;font-size:18px;font-weight:700">${esc(opts.resortName)}</td></tr>
<tr><td style="padding:24px"><h1 style="margin:0 0 8px;color:#123B63;font-size:22px">${esc(opts.heading)}</h1>
<p style="color:#172B43;line-height:1.5">${esc(opts.intro)}</p><table>${rows}</table>
<p style="margin-top:24px"><a href="${esc(opts.trackUrl)}" style="background:#F5C542;color:#123B63;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:700">View your booking</a></p>
</td></tr></table></td></tr></table></body></html>`;
  const text = `${opts.heading}\n\n${opts.intro}\n\n${opts.rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nView your booking: ${opts.trackUrl}`;
  return { html, text };
}

export function trackUrl(reference: string, token?: string | null) {
  return `${publicEnv.siteUrl}/track/${reference}${token ? `?t=${token}` : ""}`;
}
