"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { imgUrl } from "@/lib/img";
import EventTabs from "@/components/event-tabs";
import VoucherClaimButton from "@/components/voucher-claim-button";
import VoucherDetailModal from "@/components/voucher-detail-modal";
import type { Voucher } from "@/lib/vouchers";

const KIND_LABEL: Record<string, string> = { stay: "民宿", restaurant: "餐廳", activity: "體驗", catering: "外燴" };
const ymd = (s: string | null) => (s ? s.replace(/-/g, "/").slice(5) : "");

export default function VouchersExplore({ vouchers, heading = "票券", intro = "免費好康券——領了到店出示給店員看就能用。一宿一圈,順路就有優惠 🎟️", hideTabs = false }: { vouchers: Voucher[]; heading?: string; intro?: string; hideTabs?: boolean }) {
  const regions = useMemo(() => Array.from(new Set(vouchers.map((v) => v.region).filter(Boolean))) as string[], [vouchers]);
  const [region, setRegion] = useState("");
  const list = region ? vouchers.filter((v) => v.region === region) : vouchers;

  // 撈目前使用者已領過的券 → 前台直接顯示「已領取」(不再顯示可按的領取鈕)
  const [active, setActive] = useState<Voucher | null>(null);
  const [claimedIds, setClaimedIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    let alive = true;
    (async () => {
      const sb = createClient();
      const { data: { session } } = await sb.auth.getSession();
      if (!session?.user) return;
      const { data } = await sb.from("voucher_claims").select("voucher_id").eq("user_id", session.user.id);
      if (alive && data) setClaimedIds(new Set((data as { voucher_id: string }[]).map((r) => r.voucher_id)));
    })();
    return () => { alive = false; };
  }, []);

  return (
    <main className="shell" style={{ paddingTop: 92, paddingBottom: 60 }}>
      {!hideTabs && <EventTabs />}
      <h1 className="serif" style={{ fontSize: 30, marginBottom: 6 }}>{heading}</h1>
      <p style={{ color: "var(--text-2)", marginBottom: 18 }}>{intro}</p>

      {regions.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
          <button className={"chip-btn" + (region === "" ? " on" : "")} onClick={() => setRegion("")} style={chip(region === "")}>全部地區</button>
          {regions.map((r) => <button key={r} onClick={() => setRegion(r)} style={chip(region === r)}>{r}</button>)}
        </div>
      )}

      {list.length === 0 ? (
        <div style={{ textAlign: "center", color: "var(--muted)", padding: "60px 0", border: "1px solid var(--border)", borderRadius: 14 }}>目前這個地區沒有票券,換個地區看看 🙂</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))", gap: 16 }}>
          {list.map((v) => {
            const soldout = v.total_limit != null && (v.claimed ?? 0) >= v.total_limit;
            return (
            <div key={v.id} style={{ border: "1px solid var(--border)", borderRadius: 16, overflow: "hidden", background: "var(--surface-2,#fff)", display: "flex", flexDirection: "column", opacity: soldout ? 0.72 : 1 }}>
              <div onClick={() => setActive(v)} style={{ display: "block", cursor: "pointer" }}>
                {v.image
                  ? <img src={imgUrl(v.image)} alt={v.title} style={{ width: "100%", aspectRatio: "16/9", objectFit: "cover", display: "block" }} />
                  : <div style={{ width: "100%", aspectRatio: "16/9", background: "linear-gradient(120deg,#1b7366,#0f4a42)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 40 }}>🎟️</div>}
              </div>
              <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{KIND_LABEL[v.store_kind] || ""} · {v.store_name}{v.region ? ` · ${v.region}` : ""}</div>
                <div onClick={() => setActive(v)} style={{ fontWeight: 700, fontSize: 16, color: "var(--green)", cursor: "pointer" }}>{v.title}</div>
                {v.subtitle && <div style={{ fontSize: 13.5, color: "var(--text-2)" }}>{v.subtitle}</div>}
                {v.terms && <div style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5 }}>{v.terms}</div>}
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                  {v.claim_to && `領券至 ${ymd(v.claim_to)}`}{v.use_to && ` · 使用至 ${ymd(v.use_to)}`}
                  {v.per_user_limit ? ` · 每人限領 ${v.per_user_limit} 張` : ""}
                  {v.total_limit != null && (soldout
                    ? <b style={{ color: "#c0392b" }}> · 本檔已領完</b>
                    : <span> · 剩 {v.total_limit - (v.claimed ?? 0)} 張</span>)}
                </div>
                <div style={{ marginTop: "auto", paddingTop: 8 }}><VoucherClaimButton voucherId={v.id} soldout={soldout} claimed={claimedIds.has(v.id)} /></div>
              </div>
            </div>
          ); })}
        </div>
      )}
      {active && <VoucherDetailModal voucher={active} claimed={claimedIds.has(active.id)} onClose={() => setActive(null)} />}
    </main>
  );
}

function chip(on: boolean): React.CSSProperties {
  return { padding: "6px 14px", borderRadius: 999, border: "1px solid " + (on ? "var(--green)" : "var(--border)"),
    background: on ? "var(--green)" : "transparent", color: on ? "#fff" : "var(--text-2)", fontSize: 13.5, fontWeight: 600, cursor: "pointer" };
}
