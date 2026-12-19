import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ForbiddenPage() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div>
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-danger-50 text-danger">
          <ShieldAlert className="size-8" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold text-navy">You don&apos;t have access to this page</h1>
        <p className="mt-2 text-sm text-slate">Ask a super admin to update your role if you need it.</p>
        <Button asChild className="mt-6">
          <Link href="/admin">Back to overview</Link>
        </Button>
      </div>
    </div>
  );
}
