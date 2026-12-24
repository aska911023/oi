"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { logAdmin } from "@/lib/admin-log";
import { revalidateCircles } from "@/app/actions";
import { imgUrl } from "@/lib/img";
import MultiImageUploader from "@/components/admin/multi-image-uploader";
import type { VoucherCircle } from "@/lib/circles";
import type { Voucher } from "@/lib/vouchers";

type Form = {
  id?: string;
  slug: string;
  title: string;
  subtitle: string;
  image: string;
  region: string;
  voucher_ids: string[];
  published: boolean;
  sort: number;
};

const blank = (): Form => ({ slug: "", title: "", subtitle: "", image: "", region: "", voucher_ids: [], published: false, sort: 0 });

export default function CirclesAdmin({ initial, vouchers }: { initial: VoucherCircle[]; vouchers: Voucher[] }) {
  const [list, setList] = useState<VoucherCircle[]>(initial);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const voucherById = new Map(vouchers.map((v) => [v.id, v]));

  function openNew() { setForm(blank()); }
  function openEdit(c: VoucherCircle) {
    setForm({ id: c.id, slug: c.slug, title: c.title, subtitle: c.subtitle || "", image: c.image || "", region: c.region || "", voucher_ids: c.voucher_ids || [], published: c.published, sort: c.sort || 0 });
  }

  function toggleVoucher(id: string) {
    if (!form) return;
    const has = form.voucher_ids.includes(id);
    setForm({ ...form, voucher_ids: has ? form.voucher_ids.filter((x) => x !== id) : [...form.voucher_ids, id] });
  }
  function moveVoucher(i: number, dir: -1 | 1) {
    if (!form) return;
    const j = i + dir;
    if (j < 0 || j >= form.voucher_ids.length) return;
    const next = [...form.voucher_ids];
    [next[i], next[j]] = [next[j], next[i]];
    setForm({ ...form, voucher_ids: next });
  }

  async function save() {
    if (!form) return;
    const title = form.title.trim();
    if (!title) { alert("請填標題"); return; }
    const slug = (form.slug.trim() || title).replace(/\s+/g, "-");
    setBusy(true);
    const sb = createClient();
    const payload = {
      slug, title, subtitle: form.subtitle.trim() || null, image: form.image.trim() || null,
      region: form.region.trim() || null, voucher_ids: form.voucher_ids, published: form.published,
      sort: Number(form.sort) || 0, updated_at: new Date().toISOString(),
    };
    let saved: VoucherCircle | null = null;
    let err: string | null = null;
    if (form.id) {
      const { data, error } = await sb.from("voucher_circles").update(payload).eq("id", form.id).select().single();
      if (error) err = error.message; else saved = data as VoucherCircle;
    } else {
      const { data, error } = await sb.from("voucher_circles").insert(payload).select().single();
      if (error) err = error.message; else saved = data as VoucherCircle;
    }
    setBusy(false);
    if (err) { alert("儲存失敗:" + err + (/duplicate|unique/i.test(err) ? "(slug 重複,請換一個)" : "")); return; }
    if (saved) {
      setList((prev) => { const rest = prev.filter((c) => c.id !== saved!.id); return [saved!, ...rest].sort((a, b) => (a.sort - b.sort) || 0); });
      await logAdmin(form.id ? "edit" : "create", { type: "voucher", id: saved.id, name: saved.title, detail: { 動作: "好康圈" } });
      await revalidateCircles();
      setForm(null);
    }
  }

  async function remove(c: VoucherCircle) {
    if (!confirm(`確定刪除好康圈「${c.title}」?(只刪除這個策展組合,不影響任何票券)`)) return;
    const sb = createClient();
    const { error } = await sb.from("voucher_circles").delete().eq("id", c.id);
    if (error) { alert("刪除失敗:" + error.message); return; }
    setList((prev) => prev.filter((x) => x.id !== c.id));
    await logAdmin("delete", { type: "voucher", id: c.id, name: c.title, detail: { 動作: "好康圈" } });
    await revalidateCircles();
  }

  async function togglePublish(c: VoucherCircle) {
    const sb = createClient();
    const { error } = await sb.from("voucher_circles").update({ published: !c.published, updated_at: new Date().toISOString() }).eq("id", c.id);
    if (error) { alert("更新失敗:" + error.message); return; }
    setList((prev) => prev.map((x) => (x.id === c.id ? { ...x, published: !c.published } : x)));
    await revalidateCircles();
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 className="serif" style={{ fontSize: 24, margin: 0 }}>好康圈</h1>
          <p style={{ color: "var(--muted)", fontSize: 13, margin: "4px 0 0" }}>把多張票券策展成一個主題圈(例:宜蘭親子一日遊好康),產生 /circles/網址 專頁。</p>
        </div>
        <button className="btn btn-primary" onClick={openNew}>+ 新增好康圈</button>
      </div>

      {vouchers.length === 0 && (
        <p style={{ color: "var(--accent-orange, #e8590c)", fontWeight: 600, fontSize: 14 }}>目前沒有「已上架+核准」的票券可以挑選。請先到「票券」把券上架,再回來組圈。</p>
      )}

      {list.length === 0 ? (
        <p style={{ color: "var(--muted)" }}>還沒有好康圈。按「新增好康圈」開始策展。</p>
      ) : (
        <table className="atable">
          <thead><tr><th>封面</th><th>標題 / slug</th><th>票券數</th><th>狀態</th><th>操作</th></tr></thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <td>{c.image ? <img className="athumb" src={imgUrl(c.image)} alt="" /> : <div className="athumb" />}</td>
                <td><b>{c.title}</b><br /><small style={{ color: "var(--muted)" }}>/circles/{c.slug}</small></td>
                <td>{(c.voucher_ids || []).length}</td>
                <td>
                  <button className={"lnk" + (c.published ? "" : " danger")} onClick={() => togglePublish(c)}>{c.published ? "● 已上架" : "○ 未上架"}</button>
                </td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <button className="lnk" onClick={() => openEdit(c)}>編輯</button>{" · "}
                  {c.published && <><Link className="lnk" href={`/circles/${encodeURIComponent(c.slug)}`} target="_blank">前台 ↗</Link>{" · "}</>}
                  <button className="lnk danger" onClick={() => remove(c)}>刪除</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {form && (
        <>
          <div className="overlay" onClick={() => !busy && setForm(null)} />
          <div className="editor" role="dialog" aria-modal="true" style={{ maxWidth: 680 }}>
            <h2 className="serif" style={{ marginTop: 0 }}>{form.id ? "編輯好康圈" : "新增好康圈"}</h2>
            <div className="form-grid">
              <label className="wide">標題<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="例:宜蘭親子一日遊好康圈" /></label>
              <label className="wide">網址 slug<input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="留空則用標題;公開網址為 /circles/這段" /></label>
              <label className="wide">副標 / 說明<textarea value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} rows={2} placeholder="一句話介紹這個圈(會顯示在專頁與 SEO 說明)" /></label>
              <label>地區(選填)<input value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} placeholder="例:宜蘭" /></label>
              <label>排序<input type="number" value={form.sort} onChange={(e) => setForm({ ...form, sort: Number(e.target.value) })} /></label>
              <div className="wide">
                <label style={{ display: "block", marginBottom: 6 }}>封面(選填)</label>
                <MultiImageUploader value={form.image ? [form.image] : []} onChange={(imgs) => setForm({ ...form, image: imgs[0] || "" })} prefix="circle" max={1} compact />
              </div>
            </div>

            <div style={{ margin: "14px 0 6px", fontWeight: 700 }}>挑選票券({form.voucher_ids.length})</div>
            {form.voucher_ids.length > 0 && (
              <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 8, marginBottom: 10 }}>
                {form.voucher_ids.map((id, i) => {
                  const v = voucherById.get(id);
                  return (
                    <div key={id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0" }}>
                      <span style={{ color: "var(--muted)", width: 22 }}>{i + 1}.</span>
                      <span style={{ flex: 1 }}>{v ? `${v.title} · ${v.store_name}` : "(票券已不可用)"}</span>
                      <button className="lnk" onClick={() => moveVoucher(i, -1)} disabled={i === 0}>↑</button>
                      <button className="lnk" onClick={() => moveVoucher(i, 1)} disabled={i === form.voucher_ids.length - 1}>↓</button>
                      <button className="lnk danger" onClick={() => toggleVoucher(id)}>移除</button>
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ maxHeight: 240, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 10, padding: 8 }}>
              {vouchers.map((v) => {
                const on = form.voucher_ids.includes(v.id);
                return (
                  <label key={v.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", cursor: "pointer" }}>
                    <input type="checkbox" checked={on} onChange={() => toggleVoucher(v.id)} />
                    <span>{v.title} · {v.store_name}{v.region ? ` · ${v.region}` : ""}</span>
                  </label>
                );
              })}
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "14px 0" }}>
              <input type="checkbox" checked={form.published} onChange={(e) => setForm({ ...form, published: e.target.checked })} />
              <b>上架(公開這個好康圈)</b>
            </label>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button className="btn btn-ghost" onClick={() => setForm(null)} disabled={busy}>取消</button>
              <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "儲存中…" : "儲存"}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
