import { createClient } from "@/lib/supabase/server";
import CirclesAdmin from "@/components/admin/circles-admin";
import type { VoucherCircle } from "@/lib/circles";
import type { Voucher } from "@/lib/vouchers";

export const dynamic = "force-dynamic";

export default async function AdminCirclesPage() {
  const sb = await createClient();
  const [{ data: circles }, { data: vouchers }] = await Promise.all([
    sb.from("voucher_circles").select("*").order("sort").order("created_at", { ascending: false }),
    sb.from("vouchers").select("*").eq("published", true).eq("approved", true).order("created_at", { ascending: false }),
  ]);
  return <CirclesAdmin initial={(circles as VoucherCircle[]) || []} vouchers={(vouchers as Voucher[]) || []} />;
}
