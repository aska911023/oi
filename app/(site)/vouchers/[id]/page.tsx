import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { createPublicClient } from "@/lib/supabase/public";
import { imgUrl } from "@/lib/img";
import EventTabs from "@/components/event-tabs";
import VoucherClaimButton from "@/components/voucher-claim-button";

export const revalidate = 3600;
export async function generateStaticParams() { return []; }

const enc = encodeURIComponent;
const SEG: Record<string, string> = { stay: "hotel", restaurant: "restaurant", activity: "activity", catering: "catering" };
const TABLE: Record<string, string> = { stay: "stays", restaurant: "restaurants", activity: "activities", catering: "caterings" };
const KIND_LABEL: Record<string, string> = { stay: "民宿", restaurant: "餐廳", activity: "體驗", catering: "外燴" };
const ymd = (s: string | null) => (s ? s.replace(/-/g, "/") : "");

interface V {
  id: string; title: string; subtitle: string | null; terms: string | null; image: string | null;
  store_kind: string; store_id: string | null; store_name: string; region: string | null; town: string | null;
  claim_to: string | null; use_from: string | null; use_to: string | null; total_limit: number | null; per_user_limit: number;
}
interface Store { name: string; region: string | null; town: string | null; address: string | null; slug: string | null; }

async function load(id: string): Promise<V | null> {
  const sb = createPublicClient();
  const { data } = await sb.from("vouchers").select("*").eq("id", id).eq("published", true).eq("approved", true).maybeSingle();
  return (data as V) || null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const v = await load(id);
  if (!v) return { title: "票券 | 偶宿 O!" };
  return { title: `${v.title} · ${v.store_name} | 偶宿 O! 票券`, description: (v.subtitle || v.terms || `${v.store_name} 的免費好康券`).slice(0, 120) };
}

export default async function VoucherDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await load(id);
  if (!v) notFound();
  const sb = createPublicClient();

  const { data: counts } = await sb.rpc("voucher_claim_counts");
  const claimed = ((counts as Record<string, number>) || {})[v.id] || 0;
  const soldout = v.total_limit != null && claimed >= v.total_limit;

  // 綁定的店家 → 店家資訊 + 連到店家詳情頁
  let store: Store | null = null;
  let storeHref: string | null = null;
  if (v.store_id && TABLE[v.store_kind]) {
    const { data: s } = await sb.from(TABLE[v.store_kind]).select("name,region,town,address,slug").eq("id", v.store_id).maybeSingle();
    const srow = s as unknown as Store | null;
    if (srow) {
      store = srow;
      if (srow.region && SEG[v.store_kind]) storeHref = `/${enc(srow.region)}/${SEG[v.store_kind]}/${enc(srow.slug || v.store_id)}`;
    }
  }

  return (
    <main className="shell" style={{ paddingTop: 92, paddingBottom: 60, maxWidth: 680 }}>
      <EventTabs />
      <Link href="/vouchers" className="lnk">← 回票券</Link>

      <div style={{ border: "1px solid var(--border)", borderRadius: 18, overflow: "hidden", marginTop: 12 }}>
        {v.image
          ? <img src={imgUrl(v.image)} alt={v.title} style={{ width: "100%", aspectRatio: "16/8", objectFit: "cover" }} />
          : <div style={{ width: "100%", aspectRatio: "16/8", background: "linear-gradient(120deg,#1b7366,#0f4a42)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 54 }}>🎟️</div>}
        <div style={{ padding: "18px 20px" }}>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>{KIND_LABEL[v.store_kind] || ""} · {v.store_name}{v.region ? ` · ${v.region}` : ""}</div>
          <h1 className="serif" style={{ fontSize: 26, color: "var(--green)", margin: "4px 0 6px" }}>{v.title}</h1>
          {v.subtitle && <p style={{ fontSize: 15, color: "var(--text-2)" }}>{v.subtitle}</p>}
          {v.terms && <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.7, marginTop: 6, whiteSpace: "pre-line" }}>{v.terms}</p>}
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 8 }}>
            {v.claim_to && `領券至 ${ymd(v.claim_to)}`}{v.use_to && ` · 使用至 ${ymd(v.use_to)}`} · 每人限領 {v.per_user_limit} 張
            {v.total_limit != null && (soldout ? <b style={{ color: "#c0392b" }}> · 本檔已領完</b> : <span> · 剩 {v.total_limit - claimed} 張</span>)}
          </div>
          <div style={{ marginTop: 16 }}><VoucherClaimButton voucherId={v.id} soldout={soldout} selfCheck /></div>
        </div>
      </div>

      <div className="shop-block" style={{ marginTop: 20 }}>
        <h2 className="serif shop-h" style={{ fontSize: 18 }}>兌換店家</h2>
        <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: "14px 16px" }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{store?.name || v.store_name}</div>
          <div style={{ fontSize: 13.5, color: "var(--text-2)", marginTop: 2 }}>
            {[v.region || store?.region, v.town || store?.town].filter(Boolean).join(" ")}{store?.address ? ` · ${store.address}` : ""}
          </div>
          {storeHref && <Link href={storeHref} className="btn btn-ghost btn-sm" style={{ marginTop: 10, display: "inline-block" }}>查看店家 →</Link>}
          {!storeHref && <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 6 }}>此券由店家於現場提供。</div>}
        </div>
      </div>

      <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 16 }}>到店要用時,到「我的票券」按「使用」開啟 30 分鐘兌換畫面,出示給店員看。</p>
    </main>
  );
}
