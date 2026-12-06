import { createClient } from "@/lib/supabase/server";
import VouchersAdmin from "@/components/admin/vouchers-admin";
import type { Voucher } from "@/lib/vouchers";

export const dynamic = "force-dynamic";

export default async function AdminVouchersPage() {
  const sb = await createClient();
  const { data } = await sb.from("vouchers").select("*").order("created_at", { ascending: false });
  return <VouchersAdmin initial={(data as Voucher[]) || []} mode="admin" />;
}
