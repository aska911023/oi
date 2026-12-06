"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { promptLogin } from "@/lib/login-gate";

// 領券鈕:未登入→promptLogin;已登入→claim_voucher RPC。成功後提示去「我的票券」。
export default function VoucherClaimButton({ voucherId, soldout = false, claimed = false }: { voucherId: string; soldout?: boolean; claimed?: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "err">("idle");
  const [msg, setMsg] = useState("");

  if (claimed || state === "done") {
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
