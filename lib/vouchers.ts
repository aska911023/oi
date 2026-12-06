import { unstable_cache } from "next/cache";
import { createPublicClient } from "./supabase/public";

export interface Voucher {
  id: string; title: string; subtitle: string | null; terms: string | null; image: string | null;
  store_kind: string; store_id: string | null; store_name: string; region: string | null; town: string | null;
  owner_id: string | null; claim_from: string | null; claim_to: string | null;
  use_from: string | null; use_to: string | null; total_limit: number | null; per_user_limit: number;
  redeem_minutes: number; published: boolean; approved: boolean;
  claimed?: number; // 已領取數(合併 voucher_claim_counts)
}

// 前台「票券」專區:已上架+核准、仍在領券期間的券(領完也保留顯示,標「已領完」)。tag=vouchers。
export const getVouchersInitial = unstable_cache(async (): Promise<Voucher[]> => {
  const sb = createPublicClient();
  const today = new Date().toLocaleDateString("en-CA");
  const [vres, cres] = await Promise.all([
    sb.from("vouchers").select("*").eq("published", true).eq("approved", true).order("created_at", { ascending: false }).limit(60),
    sb.rpc("voucher_claim_counts"),
  ]);
  if (vres.error) throw new Error("vouchers load failed: " + vres.error.message); // 報錯就 throw,別把空值快取住卡死
  const cmap = (cres.data as Record<string, number>) || {};
  return ((vres.data as Voucher[]) || [])
    .filter((v) => !v.claim_to || v.claim_to >= today) // 領券期間結束才下檔;領完仍顯示
    .map((v) => ({ ...v, claimed: cmap[v.id] || 0 }));
}, ["vouchers-initial-v2"], { tags: ["vouchers"], revalidate: 3600 });
