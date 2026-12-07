"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { imgUrl } from "@/lib/img";
import { createClient } from "@/lib/supabase/client";
import VoucherDetailModal, { type VoucherLike } from "@/components/voucher-detail-modal";

interface V {
  title: string; subtitle: string | null; terms: string | null; image: string | null;
  store_kind: string; store_id: string | null; store_name: string; region: string | null; town: string | null;
  claim_from: string | null; claim_to: string | null; use_from: string | null; use_to: string | null;
  total_limit: number | null; per_user_limit: number | null; redeem_minutes: number | null;
}
export interface Claim {
  id: string; voucher_id: string; code: string; status: "claimed" | "used"; claimed_at: string;
  used_at: string | null; redeem_expires_at: string | null; vouchers: V | null;
}
const ymd = (s: string | null) => (s ? s.replace(/-/g, "/") : "");

export default function MyVouchers({ claims: initial }: { claims: Claim[] }) {
  const [claims, setClaims] = useState<Claim[]>(initial);
  const [active, setActive] = useState<Claim | null>(null); // 開啟兌換畫面的那張
  const [detail, setDetail] = useState<VoucherLike | null>(null); // 開啟票券詳情 modal

  const now = Date.now();
  const todayStr = new Date().toLocaleDateString("en-CA");
  const isLiveRedeem = (c: Claim) => c.status === "used" && c.redeem_expires_at && new Date(c.redeem_expires_at).getTime() > now;

  return (
    <main className="shell" style={{ paddingTop: 92, paddingBottom: 60, maxWidth: 680 }}>
      <h1 className="serif" style={{ fontSize: 28, marginBottom: 6 }}>我的票券</h1>
      <p style={{ color: "var(--text-2)", marginBottom: 20, fontSize: 14 }}>到店要用時,按「使用」開啟兌換畫面,出示給店員看。<b>開啟後就算使用,限時內出示有效。</b></p>

      {claims.length === 0 ? (
        <div style={{ textAlign: "center", color: "var(--muted)", padding: "60px 0", border: "1px solid var(--border)", borderRadius: 14 }}>
          還沒有票券。到 <Link href="/vouchers" style={{ color: "var(--green)", textDecoration: "underline" }}>票券專區</Link> 領一張吧 🎟️
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {claims.map((c) => {
            const v = c.vouchers; if (!v) return null;
            const live = isLiveRedeem(c);
            const usedDead = c.status === "used" && !live;
            const expired = c.status === "claimed" && !!v.use_to && v.use_to < todayStr; // 過使用期限未用
            return (
              <div key={c.id} style={{ display: "flex", gap: 12, border: "1px solid var(--border)", borderRadius: 14, overflow: "hidden", background: "var(--surface-2,#fff)", opacity: usedDead || expired ? 0.6 : 1 }}>
                {v.image
                  ? <img src={imgUrl(v.image)} alt="" style={{ width: 96, minWidth: 96, height: 96, objectFit: "cover" }} />
                  : <div style={{ width: 96, minWidth: 96, height: 96, background: "linear-gradient(120deg,#1b7366,#0f4a42)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30 }}>🎟️</div>}
                <div style={{ padding: "10px 12px", flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>{v.store_name}{v.region ? ` · ${v.region}` : ""}</div>
                  <div onClick={() => setDetail({ ...v, id: c.voucher_id })} style={{ fontWeight: 700, fontSize: 15.5, color: "var(--green)", cursor: "pointer" }}>{v.title}</div>
                  {v.subtitle && <div style={{ fontSize: 13, color: "var(--text-2)" }}>{v.subtitle}</div>}
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>編號 <b style={{ letterSpacing: 1 }}>{c.code}</b>{v.use_to ? ` · 使用至 ${ymd(v.use_to)}` : ""}</div>
                  <div style={{ marginTop: 8 }}>
                    {c.status === "claimed" && !expired && <button className="btn btn-primary btn-sm" onClick={() => setActive(c)}>使用</button>}
                    {c.status === "claimed" && expired && <span className="pill draft" style={{ fontSize: 12.5 }}>已過期</span>}
                    {live && <button className="btn btn-primary btn-sm" onClick={() => setActive(c)}>兌換中 · 出示</button>}
                    {usedDead && <span className="pill draft" style={{ fontSize: 12.5 }}>已使用</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {active && <RedeemModal claim={active} onClose={() => setActive(null)}
        onRedeemed={(exp) => setClaims((cs) => cs.map((x) => x.id === active.id ? { ...x, status: "used", used_at: new Date().toISOString(), redeem_expires_at: exp } : x))} />}
      {detail && <VoucherDetailModal voucher={detail} claimed onClose={() => setDetail(null)} />}
    </main>
  );
}

/* ---------- 兌換畫面(出示給店員看)---------- */
function RedeemModal({ claim, onClose, onRedeemed }: { claim: Claim; onClose: () => void; onRedeemed: (exp: string) => void }) {
  const v = claim.vouchers!;
  const [phase, setPhase] = useState<"confirm" | "live" | "expired" | "err">(
    claim.status === "used" ? (claim.redeem_expires_at && new Date(claim.redeem_expires_at).getTime() > Date.now() ? "live" : "expired") : "confirm",
  );
  const [expiresAt, setExpiresAt] = useState<number | null>(claim.redeem_expires_at ? new Date(claim.redeem_expires_at).getTime() : null);
  const [now, setNow] = useState(Date.now());
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    timer.current = setInterval(() => setNow(Date.now()), 1000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, []);
  useEffect(() => { if (phase === "live" && expiresAt && now >= expiresAt) setPhase("expired"); }, [now, expiresAt, phase]);

  async function startRedeem() {
    setMsg("");
    const { data, error } = await createClient().rpc("redeem_voucher", { p_claim: claim.id });
    if (error) { setMsg(error.message || "無法使用,請稍後再試"); setPhase("err"); return; }
    const d = data as { expires_at: string };
    const exp = new Date(d.expires_at).getTime();
    setExpiresAt(exp); setPhase("live"); onRedeemed(d.expires_at);
  }

  const remain = expiresAt ? Math.max(0, Math.floor((expiresAt - now) / 1000)) : 0;
  const mm = String(Math.floor(remain / 60)).padStart(2, "0");
  const ss = String(remain % 60).padStart(2, "0");
  const clock = new Date(now).toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  return (
    <>
      <div className="overlay" onClick={onClose} style={{ zIndex: 1300 }} />
      <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: "50% auto auto 50%", transform: "translate(-50%,-50%)", zIndex: 1301, width: "min(380px,92vw)", background: "#0f4a42", color: "#fff", borderRadius: 20, overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,.4)" }}>
        <button onClick={onClose} aria-label="關閉" style={{ position: "absolute", top: 10, right: 12, background: "none", border: "none", color: "#fff", fontSize: 22, cursor: "pointer", zIndex: 2 }}>✕</button>
        <div style={{ padding: "26px 22px 22px", textAlign: "center" }}>
          <div style={{ fontSize: 13, opacity: .85 }}>{v.store_name}</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }}>{v.title}</div>
          {v.subtitle && <div style={{ fontSize: 14, opacity: .9, marginTop: 2 }}>{v.subtitle}</div>}

          {phase === "confirm" && (
            <>
              <p style={{ fontSize: 13.5, opacity: .9, margin: "20px 0", lineHeight: 1.7 }}>按下「開始使用」後,開始 {v.redeem_minutes || 30} 分鐘倒數,請在限時內出示給店員看。<br /><b>開始後就算使用,無法取消。</b></p>
              <button onClick={startRedeem} style={bigBtn}>開始使用</button>
            </>
          )}

          {phase === "live" && (
            <>
              <div style={{ margin: "18px 0 6px", fontSize: 13, opacity: .85 }}>請出示給店員 · 剩餘時間</div>
              <div style={{ fontSize: 56, fontWeight: 800, fontVariantNumeric: "tabular-nums", letterSpacing: 2, lineHeight: 1 }}>{mm}:{ss}</div>
              <div style={{ marginTop: 14, padding: "10px 14px", background: "rgba(255,255,255,.12)", borderRadius: 12, display: "inline-block" }}>
                <div style={{ fontSize: 12, opacity: .8 }}>票券編號</div>
                <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 3 }}>{claim.code}</div>
              </div>
              {/* 當下時間 + 跳動秒數:店員一眼看出是真的即時畫面,防截圖重複用 */}
              <div style={{ marginTop: 14, fontSize: 13, opacity: .9, fontVariantNumeric: "tabular-nums" }}>⏱ {clock}</div>
            </>
          )}

          {phase === "expired" && (
            <>
              <div style={{ fontSize: 40, margin: "18px 0 8px" }}>✅</div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>已使用</div>
              <div style={{ fontSize: 13, opacity: .85, marginTop: 6 }}>這張票券已經用過了(編號 {claim.code})。</div>
              <button onClick={onClose} style={{ ...bigBtn, marginTop: 18 }}>關閉</button>
            </>
          )}

          {phase === "err" && (
            <>
              <p style={{ fontSize: 14, margin: "20px 0", color: "#ffd9d2" }}>{msg}</p>
              <button onClick={onClose} style={bigBtn}>關閉</button>
            </>
          )}
        </div>
      </div>
    </>
  );
}

const bigBtn: React.CSSProperties = { background: "#E5FA00", color: "#12201C", border: "none", borderRadius: 12, padding: "12px 26px", fontWeight: 800, fontSize: 16, cursor: "pointer" };
