"use client";

import { imgUrl } from "@/lib/img";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { GEOGRAPHIC_AREAS } from "@/lib/data";
import { revalidateVouchers } from "@/app/actions";
import MultiImageUploader from "@/components/admin/multi-image-uploader";
import type { Voucher } from "@/lib/vouchers";

const REGIONS = GEOGRAPHIC_AREAS.flatMap((a) => a.regions);
const KINDS: { v: string; l: string }[] = [
  { v: "stay", l: "民宿" }, { v: "restaurant", l: "餐廳" }, { v: "activity", l: "體驗" }, { v: "catering", l: "外燴" },
];
type Form = Partial<Voucher> & { id?: string };
interface VStat { claimed: number; used: number; views: number; store_clicks: number }
const RMETRICS: [keyof VStat, string][] = [["views", "曝光"], ["store_clicks", "導流進店"], ["claimed", "領取"], ["used", "核銷"]];

// 升降徽章:一律配箭頭+數字,不靠純色表意(品牌無紅色,跌用中性色)
function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (prev === 0) return <span style={{ fontSize: 12, color: "var(--muted)" }}>{cur > 0 ? "新增" : "—"}</span>;
  const d = Math.round(((cur - prev) / prev) * 100);
  if (d === 0) return <span style={{ fontSize: 12, color: "var(--muted)" }}>持平</span>;
  const up = d > 0;
  return <span style={{ fontSize: 12, fontWeight: 700, color: up ? "var(--green)" : "var(--text-2)" }}>{up ? "↑" : "↓"} {Math.abs(d)}%</span>;
}
const EMPTY: Form = {
  title: "", subtitle: "", terms: "", image: "", store_kind: "restaurant", store_name: "",
  region: REGIONS[0], town: "", total_limit: null, per_user_limit: 1, redeem_minutes: 30,
  claim_from: null, claim_to: null, use_from: null, use_to: null, published: false,
};

export default function VouchersAdmin({ initial, mode = "admin" }: { initial: Voucher[]; mode?: "admin" | "vendor" }) {
  const isAdmin = mode === "admin";
  const [list, setList] = useState<Voucher[]>(initial);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [vstats, setVstats] = useState<Record<string, VStat>>({}); // 每券成效

  async function loadStats() {
    const { data } = await createClient().rpc("voucher_stats");
    if (data) setVstats(data as Record<string, VStat>);
  }
  useEffect(() => { loadStats(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // 期間比較:本期 vs 前一等長期間(曝光/導流/領取/核銷的升降)
  const [rdays, setRdays] = useState(30);
  const [cur, setCur] = useState<VStat | null>(null);
  const [prev, setPrev] = useState<VStat | null>(null);
  useEffect(() => {
    const sb = createClient();
    const DAY = 86400000, now = Date.now();
    const from = new Date(now - rdays * DAY).toISOString();
    const to = new Date(now).toISOString();
    const pfrom = new Date(now - 2 * rdays * DAY).toISOString();
    let alive = true;
    Promise.all([
      sb.rpc("voucher_stats_range", { p_from: from, p_to: to }),
      sb.rpc("voucher_stats_range", { p_from: pfrom, p_to: from }),
    ]).then(([{ data: c }, { data: p }]) => {
      if (!alive) return;
      setCur((c as VStat) || null); setPrev((p as VStat) || null);
    });
    return () => { alive = false; };
  }, [rdays]);

  // 綁定店家:依類型撈可選店家(admin 全部已上架;業者只有自己的)
  const [stores, setStores] = useState<{ id: string; name: string; region: string | null; town: string | null }[]>([]);
  const STORE_TABLE: Record<string, string> = { stay: "stays", restaurant: "restaurants", activity: "activities", catering: "caterings" };
  async function loadStores(kind: string) {
    const table = STORE_TABLE[kind]; if (!table) { setStores([]); return; }
    const sb = createClient();
    const { data: { user } } = await sb.auth.getUser();
    let qq = sb.from(table).select("id,name,region,town").eq("published", true).order("name");
    if (!isAdmin && user) qq = qq.eq("owner_id", user.id);
    const { data } = await qq;
    setStores((data as { id: string; name: string; region: string | null; town: string | null }[]) || []);
  }
  useEffect(() => { if (form) loadStores(form.store_kind || "restaurant"); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [form?.store_kind, form?.id]);

  async function refresh() {
    const sb = createClient();
    const { data: { user } } = await sb.auth.getUser();
    let q = sb.from("vouchers").select("*").order("created_at", { ascending: false });
    if (!isAdmin && user) q = q.eq("owner_id", user.id);
    const { data } = await q;
    setList((data as Voucher[]) || []);
    loadStats();
    revalidateVouchers().catch(() => {});
  }

  async function save() {
    if (!form) return;
    if (!form.title?.trim() || !form.store_name?.trim()) { alert("請填活動名稱與店家名"); return; }
    setBusy(true);
    const sb = createClient();
    const payload: Record<string, unknown> = {
      title: form.title.trim(), subtitle: (form.subtitle || "").trim() || null, terms: (form.terms || "").trim() || null,
      image: form.image || null, store_id: form.store_id || null, store_kind: form.store_kind || "restaurant", store_name: form.store_name.trim(),
      region: form.region || null, town: (form.town || "").trim() || null,
      claim_from: form.claim_from || null, claim_to: form.claim_to || null,
      use_from: form.use_from || null, use_to: form.use_to || null,
      total_limit: form.total_limit === null || (form.total_limit as unknown as string) === "" ? null : Number(form.total_limit),
      per_user_limit: Number(form.per_user_limit) || 1, redeem_minutes: Number(form.redeem_minutes) || 30,
      published: isAdmin ? !!form.published : undefined,
      approved: isAdmin ? true : undefined, // admin 建立自動核准;業者送審由 guard 擋成 pending
    };
    let error;
    if (form.id) ({ error } = await sb.from("vouchers").update(payload).eq("id", form.id));
    else ({ error } = await sb.from("vouchers").insert(payload));
    setBusy(false);
    if (error) { alert("儲存失敗:" + error.message); return; }
    setForm(null); await refresh();
  }

  async function approve(v: Voucher, ok: boolean) {
    const sb = createClient();
    await sb.from("vouchers").update(ok ? { approved: true, published: true } : { approved: false, published: false }).eq("id", v.id);
    if (ok && v.owner_id) await sb.from("notifications").insert({ user_id: v.owner_id, kind: "voucher_approved", title: `你的票券「${v.title}」已通過審核並上架 🎟️`, href: "/vendor/vouchers" });
    await refresh();
  }
  async function togglePublish(v: Voucher) {
    await createClient().from("vouchers").update({ published: !v.published }).eq("id", v.id);
    await refresh();
  }
  async function remove(v: Voucher) {
    if (!confirm(`刪除票券「${v.title}」?`)) return;
    await createClient().from("vouchers").delete().eq("id", v.id);
    await refresh();
  }

  const stats = useMemo(() => {
    const vals = Object.values(vstats);
    const claimed = vals.reduce((a, x) => a + (x.claimed || 0), 0);
    const used = vals.reduce((a, x) => a + (x.used || 0), 0);
    const views = vals.reduce((a, x) => a + (x.views || 0), 0);
    const clicks = vals.reduce((a, x) => a + (x.store_clicks || 0), 0);
    return {
      total: list.length, pending: list.filter((v) => !v.approved).length, live: list.filter((v) => v.published && v.approved).length,
      views, clicks, claimed, used, rate: claimed ? Math.round((used / claimed) * 100) : 0,
    };
  }, [list, vstats]);

  return (
    <>
      {/* ── 期間比較:本期 vs 前一等長期間 ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, margin: "0 0 10px" }}>
        <h2 className="serif shop-h" style={{ margin: 0 }}>期間比較 <span className="count">本期 vs 前一期</span></h2>
        <div style={{ display: "flex", gap: 6 }}>
          {[7, 30, 90].map((d) => (
            <button key={d} onClick={() => setRdays(d)} className={"btn btn-sm " + (rdays === d ? "btn-primary" : "btn-ghost")}>近 {d} 天</button>
          ))}
        </div>
      </div>
      <div className="stats" style={{ marginBottom: 22 }}>
        {RMETRICS.map(([k, l]) => (
          <div className="stat-card" key={k}>
            <div className="n">{cur?.[k] ?? 0}</div>
            <div className="l">{l} <Delta cur={cur?.[k] ?? 0} prev={prev?.[k] ?? 0} /></div>
          </div>
        ))}
      </div>

      <h2 className="serif shop-h" style={{ marginTop: 0, marginBottom: 10 }}>總覽 <span className="count">累計</span></h2>
      <div className="stats">
        <div className="stat-card"><div className="n">{stats.total}</div><div className="l">全部</div></div>
        <div className="stat-card"><div className="n">{stats.pending}</div><div className="l">待審核</div></div>
        <div className="stat-card"><div className="n">{stats.live}</div><div className="l">已上架</div></div>
        <div className="stat-card"><div className="n">{stats.views}</div><div className="l">總曝光</div></div>
        <div className="stat-card"><div className="n">{stats.clicks}</div><div className="l">總導流</div></div>
        <div className="stat-card"><div className="n">{stats.claimed}</div><div className="l">總領取</div></div>
        <div className="stat-card"><div className="n">{stats.used}</div><div className="l">總核銷</div></div>
        <div className="stat-card"><div className="n">{stats.rate}%</div><div className="l">使用率</div></div>
      </div>
      <div className="admin-bar">
        <button className="btn btn-primary" onClick={() => setForm({ ...EMPTY })}>＋ 新增票券</button>
      </div>

      <div className="atable-wrap">
        <table className="atable">
          <thead><tr><th></th><th>名稱</th><th>店家</th><th>領券期間</th><th>狀態</th><th title="票券詳情被打開的次數">曝光</th><th title="從票券點「查看店家詳情」進店的次數">導流</th><th>領取</th><th>核銷</th><th>使用率</th><th>操作</th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={11} className="empty-row">還沒有票券,點「新增票券」建立。</td></tr>}
            {list.map((v) => (
              <tr key={v.id}>
                <td>{v.image ? <img className="athumb" src={imgUrl(v.image)} alt="" /> : <div className="athumb" />}</td>
                <td><b>{v.title}</b>{v.subtitle ? <div style={{ fontSize: 12, color: "var(--muted)" }}>{v.subtitle}</div> : null}</td>
                <td>{v.store_name}<div style={{ fontSize: 12, color: "var(--muted)" }}>{v.region || ""}</div></td>
                <td style={{ fontSize: 12.5 }}>{v.claim_from || "—"} ~ {v.claim_to || "—"}</td>
                <td>{!v.approved ? <span className="pill pending">待審核</span> : <span className={"pill " + (v.published ? "live" : "draft")}>{v.published ? "已上架" : "草稿"}</span>}</td>
                <td style={{ fontVariantNumeric: "tabular-nums" }}>{vstats[v.id]?.views ?? 0}</td>
                <td style={{ fontVariantNumeric: "tabular-nums" }}>{vstats[v.id]?.store_clicks ?? 0}</td>
                <td style={{ fontVariantNumeric: "tabular-nums" }}>{vstats[v.id]?.claimed ?? 0}</td>
                <td style={{ fontVariantNumeric: "tabular-nums" }}>{vstats[v.id]?.used ?? 0}</td>
                <td style={{ fontVariantNumeric: "tabular-nums" }}>{(() => { const s = vstats[v.id]; return s && s.claimed ? Math.round((s.used / s.claimed) * 100) + "%" : "—"; })()}</td>
                <td>
                  <div className="row-actions">
                    <button className="lnk" onClick={() => setForm({ ...v })}>編輯</button>
                    {isAdmin && !v.approved && <button className="lnk" onClick={() => approve(v, true)}>核准</button>}
                    {isAdmin && v.approved && <button className="lnk" onClick={() => togglePublish(v)}>{v.published ? "下架" : "上架"}</button>}
                    {isAdmin && v.approved && <button className="lnk danger" onClick={() => approve(v, false)}>退回</button>}
                    <button className="lnk danger" onClick={() => remove(v)}>刪除</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <>
          <div className="overlay" onClick={() => setForm(null)} />
          <div className="editor" role="dialog" aria-modal="true">
            <h2>{form.id ? "編輯票券" : "新增票券"}</h2>
            <div className="form-grid">
              <div className="wide"><label>活動名稱 *</label><input value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="例:免費升級燕麥奶 / 送一杯美式" /></div>
              <div className="wide"><label>一句品項說明</label><input value={form.subtitle || ""} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} placeholder="例:內用點一杯可更換奶類的飲品" /></div>
              <div className="wide"><label>使用條件</label><textarea rows={2} value={form.terms || ""} onChange={(e) => setForm({ ...form, terms: e.target.value })} placeholder="例:週一至週四 14:00–17:00、內用、每人限用一次" /></div>
              <div><label>店家類型</label><select value={form.store_kind} onChange={(e) => setForm({ ...form, store_kind: e.target.value, store_id: null })}>{KINDS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}</select></div>
              <div className="wide"><label>綁定店家(選了自動帶名稱/地區,票券詳情才能連到店家頁;可留空手動輸入)</label>
                <select value={form.store_id || ""} onChange={(e) => {
                  const sid = e.target.value; const s = stores.find((x) => x.id === sid);
                  setForm({ ...form, store_id: sid || null, ...(s ? { store_name: s.name, region: s.region || form.region, town: s.town || form.town } : {}) });
                }}>
                  <option value="">（不綁定 / 手動輸入店名）</option>
                  {stores.map((s) => <option key={s.id} value={s.id}>{s.name}{s.region ? `（${s.region}）` : ""}</option>)}
                </select>
              </div>
              <div><label>店家名稱 *</label><input value={form.store_name || ""} onChange={(e) => setForm({ ...form, store_name: e.target.value })} placeholder="例:海邊咖啡店" /></div>
              <div><label>地區</label><select value={form.region || ""} onChange={(e) => setForm({ ...form, region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></div>
              <div><label>鄉鎮(選填)</label><input value={form.town || ""} onChange={(e) => setForm({ ...form, town: e.target.value })} /></div>
              <div><label>領券開始</label><input type="date" value={form.claim_from || ""} onChange={(e) => setForm({ ...form, claim_from: e.target.value || null })} /></div>
              <div><label>領券結束</label><input type="date" value={form.claim_to || ""} onChange={(e) => setForm({ ...form, claim_to: e.target.value || null })} /></div>
              <div><label>使用開始</label><input type="date" value={form.use_from || ""} onChange={(e) => setForm({ ...form, use_from: e.target.value || null })} /></div>
              <div><label>使用期限</label><input type="date" value={form.use_to || ""} onChange={(e) => setForm({ ...form, use_to: e.target.value || null })} /></div>
              <div><label>全檔限發(張,留空=不限)</label><input type="number" min={0} value={form.total_limit ?? ""} onChange={(e) => setForm({ ...form, total_limit: e.target.value === "" ? null : Number(e.target.value) })} placeholder="例:20" /></div>
              <div><label>每人限領(張)</label><input type="number" min={1} value={form.per_user_limit ?? 1} onChange={(e) => setForm({ ...form, per_user_limit: Number(e.target.value) })} /></div>
              <div><label>兌換倒數(分鐘)</label><input type="number" min={5} value={form.redeem_minutes ?? 30} onChange={(e) => setForm({ ...form, redeem_minutes: Number(e.target.value) })} /></div>
              <div className="wide"><label>票券圖(選填)</label>
                <MultiImageUploader prefix="voucher" compact max={1}
                  value={form.image ? [form.image] : []} onChange={(imgs) => setForm({ ...form, image: imgs[0] || "" })} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 16, marginTop: 14, flexWrap: "wrap" }}>
              {isAdmin ? (
                <label className="check"><input type="checkbox" checked={!!form.published} onChange={(e) => setForm({ ...form, published: e.target.checked })} /> 上架(前台可見)</label>
              ) : (
                <span className="check" style={{ color: form.approved ? "var(--green)" : "var(--text-2)", fontSize: 13.5 }}>
                  {form.id && form.approved ? "✅ 已通過審核,前台可見" : "⏳ 送出後由偶宿審核,通過才會在前台公開"}
                </span>
              )}
            </div>
            <div className="editor-actions">
              <button className="btn btn-ghost" onClick={() => setForm(null)}>取消</button>
              <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "儲存中…" : "儲存"}</button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
