import { unstable_cache } from "next/cache";
import { createPublicClient } from "./supabase/public";
import type { Voucher } from "./vouchers";

// 好康圈(後台策展的票券主題包)
export interface VoucherCircle {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  image: string | null;
  region: string | null;
  voucher_ids: string[];
  published: boolean;
  sort: number;
}

// 以 slug 取單筆已上架好康圈(public client → RLS 只回 published,未上架自動 null)
export const getCircleBySlug = (slug: string) =>
  unstable_cache(
    async (): Promise<VoucherCircle | null> => {
      const sb = createPublicClient();
      const { data } = await sb.from("voucher_circles").select("*").eq("slug", slug).eq("published", true).maybeSingle();
      return (data as VoucherCircle) || null;
    },
    ["circle-by-slug", slug],
    { tags: ["circles", "vouchers"], revalidate: 3600 },
  )();

// 圈內票券(已上架+核准、仍在領券期間),依 voucher_ids 的順序回傳,附已領取數
export async function getCircleVouchers(voucherIds: string[]): Promise<Voucher[]> {
  if (!voucherIds || voucherIds.length === 0) return [];
  const sb = createPublicClient();
  const today = new Date().toLocaleDateString("en-CA");
  const [vres, cres] = await Promise.all([
    sb.from("vouchers").select("*").in("id", voucherIds).eq("published", true).eq("approved", true),
    sb.rpc("voucher_claim_counts"),
  ]);
  const cmap = (cres.data as Record<string, number>) || {};
  const byId = new Map<string, Voucher>();
  for (const v of ((vres.data as Voucher[]) || [])) {
    if (v.claim_to && v.claim_to < today) continue; // 領券期間結束就不列
    byId.set(v.id, { ...v, claimed: cmap[v.id] || 0 });
  }
  // 依策展順序排列
  return voucherIds.map((id) => byId.get(id)).filter((v): v is Voucher => !!v);
}

// 公開的好康圈清單(給 /vouchers 入口與 sitemap 用)
export const getPublishedCircles = unstable_cache(
  async (): Promise<VoucherCircle[]> => {
    const sb = createPublicClient();
    const { data } = await sb.from("voucher_circles").select("*").eq("published", true).order("sort").order("created_at", { ascending: false });
    return (data as VoucherCircle[]) || [];
  },
  ["circles-published"],
  { tags: ["circles", "vouchers"], revalidate: 3600 },
);
