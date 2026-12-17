"use client";

import { track } from "@/lib/track";

// 業者後台「分享帶客」卡:把業者自己的店家頁一鍵分享到 IG/FB/LINE 或複製連結,
// 在業者最有動機時(剛拿到管理權)提示他把粉絲/老顧客導進站——最快見效的人流來源。
export default function VendorShareCard({ items }: { items: { name: string; path: string }[] }) {
  if (!items.length) return null;

  const fullUrl = (path: string) => (typeof window !== "undefined" ? window.location.origin : "https://www.oi-stay.com") + path;

  async function doShare(it: { name: string; path: string }) {
    const url = fullUrl(it.path);
    track("vendor_share", { meta: { path: it.path } });
    const data = { title: it.name, text: `${it.name}｜偶宿 O!`, url };
    if (typeof navigator !== "undefined" && navigator.share) {
      try { await navigator.share(data); return; } catch { return; }
    }
    await copy(url);
  }
  async function copy(url: string) {
    try { await navigator.clipboard.writeText(url); alert("連結已複製:\n" + url); }
    catch { prompt("複製連結:", url); }
  }

  return (
    <section style={{ padding: "18px 20px", background: "var(--green-soft)", border: "1px solid var(--border)", borderRadius: 14 }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: "var(--green)", marginBottom: 2 }}>📣 把你的頁面分享出去,帶客人進來</div>
      <p style={{ color: "var(--text-2)", fontSize: 13.5, margin: "0 0 14px", lineHeight: 1.7 }}>
        分享給老顧客與你的 IG / FB / LINE 粉絲 —— 回訪率高,還會幫你的頁面衝 Google 曝光。這是現在把客人帶進來<b>最快</b>的方法。
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {items.map((it) => (
          <div key={it.path} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", background: "var(--surface,#fff)", border: "1px solid var(--border)", borderRadius: 10 }}>
            <span style={{ flex: 1, fontWeight: 600, fontSize: 14, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.name}</span>
            <button className="btn btn-primary btn-sm" onClick={() => doShare(it)}>分享</button>
            <button className="btn btn-ghost btn-sm" onClick={() => copy(fullUrl(it.path))}>複製連結</button>
          </div>
        ))}
      </div>
    </section>
  );
}
