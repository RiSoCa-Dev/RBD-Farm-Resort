import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Logo } from "@/components/shared/logo";
import { createClient } from "@/lib/supabase/server";
import { isAdminClientConfigured } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "First-run setup", robots: { index: false } };

export default async function SetupPage() {
  await connection();
  const configured = isSupabaseConfigured() && isAdminClientConfigured();
  if (configured) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("is_initialized");
    if (data === true) redirect("/auth/login");
  }
  const tokenSet = Boolean(process.env.SETUP_TOKEN && process.env.SETUP_TOKEN.length >= 24);
  return (
    <div className="grid min-h-screen place-items-center bg-pale px-4 py-12">
      <div className="w-full max-w-lg rounded-[var(--radius-card)] bg-white p-8 shadow-lift">
        <Logo name="RBD Farms Resort & Leisure" />
        <h1 className="mt-8 text-3xl font-semibold text-navy">Create the first administrator</h1>
        <p className="mt-2 text-sm text-slate">
          This page works only once, while no administrator exists. You need the one-time setup token from the server&apos;s
          <code className="mx-1 rounded bg-mist px-1">SETUP_TOKEN</code> environment variable.
        </p>
        {!configured ? (
          <p className="mt-6 rounded-xl bg-warning-50 p-4 text-sm text-warning">Supabase is not configured yet. Set the environment variables in INSTALLATION.md first.</p>
        ) : !tokenSet ? (
          <p className="mt-6 rounded-xl bg-warning-50 p-4 text-sm text-warning">Set a random SETUP_TOKEN (at least 24 characters) on the server, then reload this page.</p>
        ) : (
          <div className="mt-8">
            <SetupForm />
          </div>
        )}
      </div>
    </div>
  );
}
