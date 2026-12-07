import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MyVouchers, { type Claim } from "@/components/my-vouchers";

export const dynamic = "force-dynamic";

export default async function MyVouchersPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/me/vouchers");
  const { data } = await sb.from("voucher_claims")
    .select("id, voucher_id, code, status, claimed_at, used_at, redeem_expires_at, vouchers(title, subtitle, terms, image, store_kind, store_id, store_name, region, town, claim_from, claim_to, use_from, use_to, total_limit, per_user_limit, redeem_minutes)")
    .eq("user_id", user.id).order("claimed_at", { ascending: false });
  return <MyVouchers claims={((data || []) as unknown as Claim[])} />;
}
