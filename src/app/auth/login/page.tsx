import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";
import { firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="text-3xl font-semibold text-navy">Welcome back</h1>
      <p className="mt-2 text-sm text-slate">Sign in to manage your bookings or the resort.</p>
      {firstParam(sp.error) ? (
        <p role="alert" className="mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger">That link is invalid or has expired. Please try again.</p>
      ) : null}
      <div className="mt-8">
        <LoginForm next={firstParam(sp.next) ?? ""} />
      </div>
      <div className="mt-6 flex justify-between text-sm">
        <Link href="/auth/forgot-password" className="font-medium text-royal hover:underline">Forgot password?</Link>
        <Link href="/auth/signup" className="font-medium text-royal hover:underline">Create an account</Link>
      </div>
    </>
  );
}
