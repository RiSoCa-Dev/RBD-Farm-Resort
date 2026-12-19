import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { PoolForm } from "@/components/admin/pool-forms";
import { Card, CardBody } from "@/components/ui/card";
import type { Amenity } from "@/types";

export const metadata: Metadata = { title: "Add pool" };

export default async function NewPoolPage() {
  await requirePermission("pools.manage", "/admin/pools/new");
  const supabase = await createClient();
  const { data } = await supabase.from("amenities").select("*").eq("is_active", true).order("sort_order");
  return (
    <>
      <Link href="/admin/pools" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-royal hover:underline"><ArrowLeft className="size-4" /> Pools</Link>
      <PageHeader title="Add a pool" description="New pools start as drafts. Publish when the details are confirmed." />
      <Card><CardBody><PoolForm amenities={(data ?? []) as Amenity[]} selectedAmenities={[]} /></CardBody></Card>
    </>
  );
}
