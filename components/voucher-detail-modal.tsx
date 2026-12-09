"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { imgUrl } from "@/lib/img";
import { createClient } from "@/lib/supabase/client";
import { track } from "@/lib/track";
import VoucherClaimButton from "@/components/voucher-claim-button";

export interface VoucherLike {
  id: string; title: string; subtitle: string | null; terms: string | null; image: string | null;
  store_kind: string; store_id: string | null; store_name: string; region: string | null; town: string | null;
  claim_from?: string | null; claim_to?: string | null; use_from?: string | null; use_to: string | null;
  total_limit?: number | null; per_user_limit?: number | null; redeem_minutes?: number | null; claimed?: number;
}
const SEG: Record<string, string> = { stay: "hotel", restaurant: "restaurant", activity: "activity", catering: "catering" };
const TABLE: Record<string, string> = { stay: "stays", restaurant: "restaurants", activity: "activities", catering: "caterings" };
const KIND_LABEL: Record<string, string> = { stay: "民宿", restaurant: "餐廳", activity: "體驗", catering: "外燴" };
const ymd = (s: string | null | undefined) => (s ? s.replace(/-/g, "/") : "");

// 票券彈出式詳情(跟 place 詳情 modal 同款:overlay + detail + X)。
export default function VoucherDetailModal({ voucher: v, claimed, onClose }: { voucher: VoucherLike; claimed?: boolean; onClose: () => void }) {
  const [storeHref, setStoreHref] = useState<string | null>(null);
  const soldout = v.total_limit != null && (v.claimed ?? 0) >= v.total_limit;

  // 曝光:票券詳情被打開(推薦來源追蹤)
  useEffect(() => { track("voucher_view", { meta: { voucher_id: v.id } }); }, [v.id]);

  useEffect(() => {
    if (!v.store_id || !TABLE[v.store_kind]) return;
    let alive = true;
    createClient().from(TABLE[v.store_kind]).select("slug,region").eq("id", v.store_id).maybeSingle().then(({ data }) => {
      if (!alive || !data) return;
      const d = data as { slug?: string; region?: string };
      if (d.region && SEG[v.store_kind]) setStoreHref(`/${encodeURIComponent(d.region)}/${SEG[v.store_kind]}/${encodeURIComponent(d.slug || v.store_id!)}`);
    });
    return () => { alive = false; };
  }, [v.store_id, v.store_kind]);

  const info: [string, string][] = [];
  if (v.claim_from || v.claim_to) info.push(["領券期間", [ymd(v.claim_from), ymd(v.claim_to)].filter(Boolean).join(" ~ ")]);
  info.push(["使用期限", [ymd(v.use_from), ymd(v.use_to)].filter(Boolean).join(" ~ ") || "不限"]);
  if (v.total_limit != null) info.push(["限量", soldout ? "本檔已領完" : `全檔 ${v.total_limit} 張`]);
  if (v.per_user_limit) info.push(["每人限領", `${v.per_user_limit} 張`]);
  if (v.redeem_minutes) info.push(["使用方式", `到店按「使用」開啟 ${v.redeem_minutes} 分鐘兌換畫面,出示給店員`]);

  return (
    <>
      <div className="overlay" onClick={onClose} style={{ zIndex: 1200 }} />
      <div className="detail" role="dialog" aria-modal="true" style={{ zIndex: 1201 }}>
        <button className="close" onClick={onClose} aria-label="關閉">✕</button>
        <div className="detail-imgwrap">
          {v.image
            ? <img className="detail-img" src={imgUrl(v.image)} alt={v.title} />
            : <div className="detail-img photo-ph" style={{ display: "flex", alignItems: "center", justifyContent: "center", fontSize: 60 }}>🎟️</div>}
        </div>
        {v.image && <div className="hc-refnote">圖片僅供參考</div>}
        <div className="detail-body">
          <div className="card-eyebrow">{v.region || ""}{v.town ? " · " + v.town : ""} · {KIND_LABEL[v.store_kind] || "好康"} · 免費券</div>
          <h2>{v.title}</h2>
          {v.subtitle && <p>{v.subtitle}</p>}
          {v.terms && <p style={{ color: "var(--text-2)", fontSize: 14, whiteSpace: "pre-line" }}>{v.terms}</p>}

          <dl className="pd-scalars" style={{ marginTop: 10 }}>
            {info.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}
          </dl>

          <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: "12px 14px", marginTop: 12 }}>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>兌換店家</div>
            <div style={{ fontWeight: 700, fontSize: 15.5, marginTop: 2 }}>{v.store_name}</div>
            {storeHref && <Link href={storeHref} className="btn btn-ghost btn-sm" style={{ marginTop: 8, display: "inline-block" }}
              onClick={() => track("voucher_click_store", { meta: { voucher_id: v.id, store_kind: v.store_kind, store_id: v.store_id } })}>查看店家詳情 →</Link>}
          </div>

          <div className="detail-actions" style={{ marginTop: 14 }}>
            <VoucherClaimButton voucherId={v.id} soldout={soldout} claimed={claimed} selfCheck />
          </div>
        </div>
      </div>
    </>
  );
}
