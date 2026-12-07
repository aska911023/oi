import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { createPublicClient } from "@/lib/supabase/public";
import PhotoCarousel from "@/components/photo-carousel";
import EventTabs from "@/components/event-tabs";
import VoucherClaimButton from "@/components/voucher-claim-button";

export const revalidate = 3600;
export async function generateStaticParams() { return []; }

const enc = encodeURIComponent;
const SEG: Record<string, string> = { stay: "hotel", restaurant: "restaurant", activity: "activity", catering: "catering" };
const TABLE: Record<string, string> = { stay: "stays", restaurant: "restaurants", activity: "activities", catering: "caterings" };
const KIND_LABEL: Record<string, string> = { stay: "民宿", restaurant: "餐廳", activity: "體驗", catering: "外燴" };
const ymd = (s: string | null) => (s ? s.replace(/-/g, "/") : "");
const toImgs = (image?: string | null, images?: string[] | null) => (images && images.length ? images : image ? [image] : []);

interface V {
  id: string; title: string; subtitle: string | null; terms: string | null; image: string | null; images: string[] | null;
  store_kind: string; store_id: string | null; store_name: string; region: string | null; town: string | null;
  claim_from: string | null; claim_to: string | null; use_from: string | null; use_to: string | null;
  total_limit: number | null; per_user_limit: number; redeem_minutes: number;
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
  return {
    title: `${v.title} · ${v.store_name} | 偶宿 O! 票券`,
    description: (v.subtitle || v.terms || `${v.store_name} 的免費好康券`).slice(0, 120),
    alternates: { canonical: `/vouchers/${v.id}` },
  };
}

export default async function VoucherDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await load(id);
  if (!v) notFound();
  const sb = createPublicClient();

  const { data: counts } = await sb.rpc("voucher_claim_counts");
  const claimed = ((counts as Record<string, number>) || {})[v.id] || 0;
  const soldout = v.total_limit != null && claimed >= v.total_limit;
  const imgs = toImgs(v.image, v.images);

  // 綁定店家 → 店家資訊 + 連店家詳情頁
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

  const info: [string, string][] = [
    ["領券期間", [ymd(v.claim_from), ymd(v.claim_to)].filter(Boolean).join(" ~ ") || "不限"],
    ["使用期限", [ymd(v.use_from), ymd(v.use_to)].filter(Boolean).join(" ~ ") || "不限"],
    ["限量", v.total_limit != null ? (soldout ? "本檔已領完" : `全檔 ${v.total_limit} 張 · 剩 ${v.total_limit - claimed}`) : "不限量"],
    ["每人限領", `${v.per_user_limit} 張`],
    ["使用方式", `到店按「使用」開啟 ${v.redeem_minutes} 分鐘兌換畫面,出示給店員看`],
  ];

  const ld = {
    "@context": "https://schema.org", "@type": "Offer", name: v.title,
    description: v.subtitle || v.terms || undefined, image: imgs.length ? imgs : undefined,
    price: 0, priceCurrency: "TWD", availability: soldout ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
    seller: { "@type": "Organization", name: v.store_name },
    url: `https://www.oi-stay.com/vouchers/${v.id}`,
  };

  return (
    <main className="shell" style={{ paddingTop: 100, paddingBottom: 70, maxWidth: 860 }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <EventTabs />
      <nav className="card-eyebrow" style={{ marginBottom: 10 }}>
        <Link href="/" className="lnk">偶宿 O!</Link> · <Link href="/vouchers" className="lnk">票券</Link>
      </nav>

      <div className="shop">
        {imgs.length > 0
          ? <><div className="shop-hero-c"><PhotoCarousel images={imgs} alt={v.title} /></div><div className="hc-refnote">圖片僅供參考</div></>
          : <div className="shop-hero-c" style={{ aspectRatio: "16/9", background: "linear-gradient(120deg,#1b7366,#0f4a42)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 64, borderRadius: 16 }}>🎟️</div>}

        <div className="card-eyebrow" style={{ marginTop: 18 }}>{v.region || store?.region}{(v.town || store?.town) ? " · " + (v.town || store?.town) : ""}<span className="dot" />{KIND_LABEL[v.store_kind] || "好康"} · 免費券</div>
        <h1 className="serif shop-title">{v.title}</h1>
        {v.subtitle && <p className="shop-desc">{v.subtitle}</p>}
        {v.terms && <p className="shop-desc" style={{ fontSize: 14.5, color: "var(--text-2)", whiteSpace: "pre-line" }}>{v.terms}</p>}

        <div className="detail-actions" style={{ margin: "16px 0 4px", alignItems: "center" }}>
          <VoucherClaimButton voucherId={v.id} soldout={soldout} selfCheck />
          {storeHref && <Link href={storeHref} className="btn btn-ghost">查看店家 →</Link>}
        </div>

        <div className="shop-block">
          <h2 className="serif shop-h">票券資訊</h2>
          <dl className="pd-scalars">{info.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}</dl>
        </div>

        <div className="shop-block">
          <h2 className="serif shop-h">兌換店家</h2>
          <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{store?.name || v.store_name}</div>
            {(v.region || store?.region || store?.address) && (
              <div className="card-eyebrow" style={{ textTransform: "none", letterSpacing: 0, fontSize: 14, color: "var(--text-2)", marginTop: 4 }}>📍 {[v.region || store?.region, v.town || store?.town, store?.address].filter(Boolean).join(" ")}</div>
            )}
            {storeHref
              ? <Link href={storeHref} className="btn btn-ghost btn-sm" style={{ marginTop: 10, display: "inline-block" }}>查看店家詳情 →</Link>
              : <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 6 }}>此券由店家於現場提供。</div>}
          </div>
        </div>

        <div className="notice">免費好康券,到店出示即可使用;實際兌換以店家現場為準。偶宿不經手金流。</div>
      </div>
    </main>
  );
}
