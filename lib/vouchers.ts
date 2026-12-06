import { unstable_cache } from "next/cache";
import { createPublicClient } from "./supabase/public";

export interface Voucher {
  id: string; title: string; subtitle: string | null; terms: string | null; image: string | null;
  store_kind: string; store_id: string | null; store_name: string; region: string | null; town: string | null;
  owner_id: string | null; claim_from: string | null; claim_to: string | null;
  use_from: string | null; use_to: string | null; total_limit: number | null; per_user_limit: number;
  redeem_minutes: number; published: boolean; approved: boolean;
}

// 前台「票券」專區:已上架+核准、仍在領券期間的券。tag=vouchers(後台存檔 on-demand 更新)。
export const getVouchersInitial = unstable_cache(async (): Promise<Voucher[]> => {
  const sb = createPublicClient();
  const today = new Date().toLocaleDateString("en-CA");
  const { data } = await sb.from("vouchers").select("*")
    .eq("published", true).eq("approved", true)
    .order("created_at", { ascending: false }).limit(60);
  return ((data as Voucher[]) || []).filter((v) => !v.claim_to || v.claim_to >= today);
}, ["vouchers-initial"], { tags: ["vouchers"], revalidate: 3600 });
