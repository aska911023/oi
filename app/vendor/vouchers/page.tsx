import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import VouchersAdmin from "@/components/admin/vouchers-admin";
import type { Voucher } from "@/lib/vouchers";

export const dynamic = "force-dynamic";

export default async function VendorVouchersPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/vendor/vouchers");
  const { data } = await sb.from("vouchers").select("*").eq("owner_id", user.id).order("created_at", { ascending: false });
  return (
    <>
      <div className="vendor-page-head">
        <h2>票券</h2>
        <p>發一張店內做得到的免費優惠券,旅客領取後到店出示給店員看就能用。送出後由偶宿審核,通過才會上架。</p>
      </div>
      <VouchersAdmin initial={(data as Voucher[]) || []} mode="vendor" />
    </>
  );
}
