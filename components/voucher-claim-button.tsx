"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { promptLogin } from "@/lib/login-gate";

// 領券鈕:未登入→promptLogin;已登入→claim_voucher RPC。成功後提示去「我的票券」。
//   claimed:由上層(專區一次撈)帶入;selfCheck:自己查是否已領(詳情頁單一按鈕用)。
export default function VoucherClaimButton({ voucherId, soldout = false, claimed = false, selfCheck = false }: { voucherId: string; soldout?: boolean; claimed?: boolean; selfCheck?: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "err">("idle");
  const [alreadyClaimed, setAlreadyClaimed] = useState(claimed);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!selfCheck || claimed) return;
    let alive = true;
    (async () => {
      const sb = createClient();
      const { data: { session } } = await sb.auth.getSession();
      if (!session?.user) return;
      const { data } = await sb.from("voucher_claims").select("id").eq("voucher_id", voucherId).eq("user_id", session.user.id).limit(1);
      if (alive && data && data.length) setAlreadyClaimed(true);
    })();
    return () => { alive = false; };
  }, [selfCheck, claimed, voucherId]);

  if (alreadyClaimed || state === "done") {
    return <div style={{ fontSize: 13.5, color: "var(--green)", fontWeight: 600 }}>✅ 已領取 · 去 <Link href="/me/vouchers" style={{ textDecoration: "underline" }}>我的票券</Link></div>;
  }
  if (soldout) return <button className="btn btn-ghost btn-sm" disabled style={{ opacity: .7 }}>本檔已領完</button>;

  async function claim() {
    const sb = createClient();
    const { data: { session } } = await sb.auth.getSession();
    if (!session?.user) {
      promptLogin(typeof window !== "undefined" ? window.location.pathname : "/vouchers", {
        title: "領取票券", desc: "加入會員即可免費領券,到店出示給店員看就能用。",
      });
      return;
    }
    setState("busy"); setMsg("");
    const { error } = await sb.rpc("claim_voucher", { p_voucher: voucherId });
    if (error) { setState("err"); setMsg(error.message || "領取失敗,請稍後再試"); return; }
    setState("done");
  }

  return (
    <div>
      <button className="btn btn-primary btn-sm" disabled={state === "busy"} onClick={claim}>
        {state === "busy" ? "領取中…" : "領取"}
      </button>
      {state === "err" && <div style={{ fontSize: 12.5, color: "#c0392b", marginTop: 4 }}>{msg}</div>}
    </div>
  );
}
