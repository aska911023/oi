"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { promptLogin } from "@/lib/login-gate";
import type { RoomType } from "@/lib/types";

interface AvailInfo { available: number | null; closed: boolean; price: number }

const pad = (n: number) => String(n).padStart(2, "0");
const WD = ["日", "一", "二", "三", "四", "五", "六"];

// 消費者線上訂房:登入牆 → 表單 → create_booking RPC → 顯示訂單編號 + 確認訊息(booking_note)。
// 偶宿不經手金流,款項由房客直接匯給民宿。
export default function BookNow({ stayId, stayName, rooms, bookingNote, depositPct }: {
  stayId: string; stayName: string; rooms: RoomType[]; bookingNote?: string | null; depositPct?: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ci, setCi] = useState("");
  const [co, setCo] = useState("");
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [avail, setAvail] = useState<Record<string, AvailInfo>>({});
  const [calY, setCalY] = useState(() => new Date().getFullYear());
  const [calM, setCalM] = useState(() => new Date().getMonth()); // 0-11
  const [cal, setCal] = useState<Record<string, { open: boolean; price: number | null }>>({}); // 每日房況:哪天有房、最低價
  const lock = useRef(false); // 防連點兩下重複建單(用 ref,state 非同步擋不住)

  const today = new Date().toLocaleDateString("en-CA"); // 本地時區 YYYY-MM-DD(避免 UTC 差一天)
  const nights = (() => {
    if (!ci || !co) return 0;
    const d = (new Date(co).getTime() - new Date(ci).getTime()) / 86400000;
    return d > 0 ? Math.round(d) : 0;
  })();
  // 入住期間每一晚(含入住、不含退房)
  const nightsList = (() => {
    if (!ci || !co || nights <= 0) return [] as string[];
    const out: string[] = []; const d = new Date(ci + "T00:00:00"); const end = new Date(co + "T00:00:00");
    while (d < end) { out.push(d.toLocaleDateString("en-CA")); d.setDate(d.getDate() + 1); }
    return out;
  })();
  // 選好日期 → 撈「真實房況」(RPC:有效房間數−已訂、是否休、區間價),前後台一致、不超賣
  useEffect(() => {
    if (!ci || !co || nights <= 0 || rooms.length === 0) { setAvail({}); return; }
    let alive = true;
    createClient().rpc("booking_availability", { p_stay_id: stayId, p_check_in: ci, p_check_out: co })
      .then(({ data }) => {
        if (!alive) return;
        const m: Record<string, AvailInfo> = {};
        for (const row of (data as { room_type_id: string; available: number | null; closed: boolean; price: number }[]) || [])
          m[row.room_type_id] = { available: row.available, closed: !!row.closed, price: Number(row.price) };
        setAvail(m);
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ci, co]);
  // 某房型整段入住期間:可不可訂、剩幾間(真實剩餘)、該期間總價(含特殊日價)
  function roomAvail(r: RoomType) {
    const base = Number(r.price) || 0;
    const a = avail[r.id];
    if (!a) return { available: true, maxQty: null as number | null, price: base * nights }; // 尚未撈到 → 用底價估
    const maxQty = a.closed ? 0 : a.available; // number|null(null = 不限)
    return { available: !a.closed && (a.available === null || a.available > 0), maxQty, price: a.price };
  }
  const setQty = (id: string, q: number) => {
    const r = rooms.find((x) => x.id === id);
    const mx = r && nightsList.length ? roomAvail(r).maxQty : null;
    setPicked((p) => ({ ...p, [id]: Math.max(0, mx == null ? q : Math.min(q, mx)) }));
  };
  const total = rooms.reduce((s, r) => s + (nightsList.length ? roomAvail(r).price : (Number(r.price) || 0) * nights) * (picked[r.id] || 0), 0);
  const deposit = Math.round(total * (depositPct || 0) / 100);

  // 開窗 / 切月 → 撈該月每日房況(哪幾天有房、最低價),讓消費者直接看、直接點,不用先盲選日期
  useEffect(() => {
    if (!open || rooms.length === 0) return;
    const last = new Date(calY, calM + 1, 0).getDate();
    const from = `${calY}-${pad(calM + 1)}-01`;
    const to = `${calY}-${pad(calM + 1)}-${pad(last)}`;
    let alive = true;
    createClient().rpc("stay_day_availability", { p_stay_id: stayId, p_from: from, p_to: to }).then(({ data }) => {
      if (!alive) return;
      setCal((prev) => {
        const next = { ...prev };
        for (const r of (data as { d: string; open: boolean; price: number | null }[]) || []) next[r.d] = { open: r.open, price: r.price };
        return next;
      });
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, calY, calM]);

  // 點某天:選入住 → 再選退房;整段每晚都要可訂
  function pickDay(dateStr: string) {
    if (dateStr < today) return;
    const info = cal[dateStr];
    if (info && info.open === false) return; // 不可訂的日期不給點
    setErr(null);
    if (!ci || (ci && co)) { setCi(dateStr); setCo(""); return; } // 重新開始選
    if (dateStr > ci) {
      const dd = new Date(ci + "T00:00:00"); const end = new Date(dateStr + "T00:00:00");
      while (dd < end) { const k = dd.toLocaleDateString("en-CA"); if (cal[k] && cal[k].open === false) { setErr("所選期間內有不可訂的日期,請重新選擇"); return; } dd.setDate(dd.getDate() + 1); }
      setCo(dateStr);
    } else { setCi(dateStr); setCo(""); }
  }

  const nowY = new Date().getFullYear(), nowM = new Date().getMonth();
  const atCurMonth = calY === nowY && calM === nowM;
  const prevMonth = () => { if (atCurMonth) return; if (calM === 0) { setCalY(calY - 1); setCalM(11); } else setCalM(calM - 1); };
  const nextMonth = () => { if (calM === 11) { setCalY(calY + 1); setCalM(0); } else setCalM(calM + 1); };
  const firstDow = new Date(calY, calM, 1).getDay();
  const daysInMonth = new Date(calY, calM + 1, 0).getDate();

  async function openForm() {
    const sb = createClient();
    const { data: { session } } = await sb.auth.getSession();
    const user = session?.user ?? null;
    if (!user) {
      promptLogin(typeof window !== "undefined" ? window.location.pathname : "/", {
        title: "線上訂房", desc: "加入會員即可線上預訂,訂單會直接送到民宿。",
      });
      return;
    }
    setOpen(true);
  }

  async function submit() {
    if (lock.current) return;
    setErr(null);
    if (!ci || !co) { setErr("請選擇入住與退房日期"); return; }
    if (ci < today) { setErr("入住日不能早於今天"); return; }
    if (nights <= 0) { setErr("退房日需晚於入住日"); return; }
    if (!name.trim() || !phone.trim()) { setErr("請填寫姓名與電話"); return; }
    const roomsArr = Object.entries(picked).filter(([, q]) => q > 0).map(([room_type_id, qty]) => ({ room_type_id, qty }));
    if (rooms.length > 0 && roomsArr.length === 0) { setErr("請選擇房型與數量"); return; }
    lock.current = true; setBusy(true);
    const sb = createClient();
    const { data, error } = await sb.rpc("create_booking", {
      p_stay_id: stayId, p_check_in: ci, p_check_out: co, p_adults: adults, p_children: children,
      p_guest_name: name, p_guest_phone: phone, p_guest_email: email, p_note: note, p_rooms: roomsArr,
    });
    setBusy(false); lock.current = false;
    if (error) { setErr(error.message || "送出失敗,請稍後再試"); return; }
    setDone(data as string);
  }

  const field: React.CSSProperties = { width: "100%", padding: "9px 11px", border: "1px solid var(--border)", borderRadius: 9, fontSize: 15, background: "#fff", color: "var(--text)" };
  const lbl: React.CSSProperties = { fontSize: 13, color: "var(--text-2)", fontWeight: 600, display: "block", marginBottom: 5 };

  return (
    <>
      <button className="btn btn-primary" onClick={openForm}>📅 線上訂房</button>
      {open && (
        <>
          <div className="overlay" onClick={() => !busy && setOpen(false)} style={{ zIndex: 1200 }} />
          <div className="detail" role="dialog" aria-modal="true" style={{ maxWidth: 540, zIndex: 1201 }}>
            <button className="close" onClick={() => setOpen(false)} aria-label="關閉">✕</button>
            <div className="detail-body">
              {done ? (
                <div style={{ textAlign: "center", padding: "6px 0" }}>
                  <div style={{ fontSize: 42 }}>✅</div>
                  <h2 className="serif" style={{ marginTop: 4 }}>訂房已送出</h2>
                  <p style={{ color: "var(--text-2)" }}>訂單編號 <b style={{ letterSpacing: 1 }}>{done}</b></p>
                  <p style={{ color: "var(--text-2)", fontSize: 14 }}>目前狀態:<b>待民宿確認</b>,確認後會與您聯繫。</p>
                  <div style={{ marginTop: 16, textAlign: "left", background: "var(--green-soft)", borderRadius: 11, padding: "14px 16px" }}>
                    {deposit > 0 && <div style={{ fontWeight: 700, color: "var(--green)", marginBottom: 8, fontSize: 15 }}>💰 請匯訂金 NT$ {deposit.toLocaleString()} <span style={{ fontWeight: 400, fontSize: 12.5, color: "var(--muted)" }}>(總價的 {depositPct}%)</span></div>}
                    <div style={{ fontWeight: 700, color: "var(--green)", marginBottom: 6 }}>💳 匯款 / 確認訊息</div>
                    {bookingNote
                      ? <div style={{ whiteSpace: "pre-line", fontSize: 14, lineHeight: 1.7 }}>{bookingNote}</div>
                      : <div style={{ fontSize: 14, color: "var(--muted)" }}>民宿確認訂單後,會提供匯款帳戶 / 付款方式給您。</div>}
                  </div>
                  <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 12 }}>可隨時到 <a href="/me/bookings" style={{ color: "var(--green)", textDecoration: "underline" }}>我的訂房</a> 查看狀態;民宿確認後會通知你。</p>
                  <button className="btn btn-primary" style={{ marginTop: 10 }} onClick={() => { setOpen(false); setDone(null); }}>完成</button>
                </div>
              ) : (
                <>
                  <h2 className="serif" style={{ marginBottom: 4 }}>線上訂房</h2>
                  <p style={{ color: "var(--text-2)", fontSize: 14, marginBottom: 16 }}>{stayName}</p>
                  <label style={lbl}>選擇日期 <span style={{ fontWeight: 400, color: "var(--muted)" }}>· 綠色=有房,點入住日再點退房日</span></label>
                  <div style={{ border: "1px solid var(--border)", borderRadius: 12, overflow: "hidden" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 10px", borderBottom: "1px solid var(--border)" }}>
                      <button type="button" onClick={prevMonth} disabled={atCurMonth} style={{ border: "none", background: "none", fontSize: 20, lineHeight: 1, cursor: atCurMonth ? "default" : "pointer", color: atCurMonth ? "var(--border)" : "var(--text-2)", padding: "0 8px" }}>‹</button>
                      <b style={{ fontVariantNumeric: "tabular-nums", fontSize: 15 }}>{calY} 年 {calM + 1} 月</b>
                      <button type="button" onClick={nextMonth} style={{ border: "none", background: "none", fontSize: 20, lineHeight: 1, cursor: "pointer", color: "var(--text-2)", padding: "0 8px" }}>›</button>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)" }}>
                      {WD.map((w, i) => <div key={w} style={{ textAlign: "center", fontSize: 11, color: i === 0 || i === 6 ? "#c0564f" : "var(--muted)", padding: "6px 0", fontWeight: 700 }}>{w}</div>)}
                      {Array.from({ length: firstDow }).map((_, i) => <div key={"b" + i} />)}
                      {Array.from({ length: daysInMonth }).map((_, i) => {
                        const day = i + 1;
                        const dateStr = `${calY}-${pad(calM + 1)}-${pad(day)}`;
                        const info = cal[dateStr];
                        const past = dateStr < today;
                        const closed = !past && !!info && info.open === false;
                        const openDay = !past && (!info || info.open);
                        const sel = dateStr === ci || dateStr === co;
                        const inRange = !!(ci && co && dateStr > ci && dateStr < co);
                        return (
                          <button type="button" key={dateStr} disabled={past || closed} onClick={() => pickDay(dateStr)}
                            style={{
                              border: "none", borderTop: "1px solid var(--border)",
                              background: sel ? "var(--green)" : inRange ? "var(--green-soft)" : "transparent",
                              color: sel ? "#fff" : (past || closed) ? "var(--muted)" : "var(--text)",
                              padding: "6px 0 4px", minHeight: 46, cursor: (past || closed) ? "default" : "pointer",
                              display: "flex", flexDirection: "column", alignItems: "center", gap: 1,
                              textDecoration: closed ? "line-through" : "none", opacity: past ? 0.45 : 1,
                            }}>
                            <span style={{ fontSize: 13, fontWeight: 600 }}>{day}</span>
                            {openDay && info?.price != null && !sel && <span style={{ fontSize: 9, color: "var(--green)" }}>{info.price.toLocaleString()}</span>}
                            {closed && <span style={{ fontSize: 9 }}>滿</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {ci && <p style={{ fontSize: 13.5, marginTop: 8, color: "var(--text-2)" }}>入住 <b>{ci}</b>{co ? <> → 退房 <b>{co}</b> · 共 {nights} 晚</> : <span style={{ color: "var(--muted)" }}> · 再點一天選退房日</span>}</p>}
                  {(() => {
                    const prefix = `${calY}-${pad(calM + 1)}-`;
                    const keys = Object.keys(cal).filter((k) => k.startsWith(prefix));
                    if (keys.length && !keys.some((k) => cal[k].open)) return <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>此月民宿尚未開放可訂日期,可切換其他月份,或用上方「官方 LINE / 私訊民宿」詢問。</p>;
                    return null;
                  })()}

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
                    <div><label style={lbl}>大人</label><input style={field} type="number" min={1} value={adults} onChange={(e) => setAdults(Math.max(1, Number(e.target.value)))} /></div>
                    <div><label style={lbl}>小孩</label><input style={field} type="number" min={0} value={children} onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))} /></div>
                  </div>

                  {rooms.length > 0 && (
                    <div style={{ marginTop: 14 }}>
                      <label style={lbl}>選擇房型 / 數量</label>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {rooms.map((r) => {
                          const av = roomAvail(r); const sel = nightsList.length > 0; const full = sel && !av.available;
                          return (
                          <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, border: "1px solid var(--border)", borderRadius: 9, padding: "8px 10px", opacity: full ? 0.55 : 1 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 14 }}>{r.kind === "whole" ? "包棟 · " : ""}{r.name}
                                {sel && (full ? <span style={{ color: "#c0392b", fontSize: 12, marginLeft: 6 }}>· 此日期不可訂</span>
                                  : av.maxQty != null ? <span style={{ color: "var(--green)", fontSize: 12, marginLeft: 6 }}>· 剩 {av.maxQty} 間</span>
                                  : <span style={{ color: "var(--green)", fontSize: 12, marginLeft: 6 }}>· 可訂</span>)}
                              </div>
                              {Number(r.price) > 0 && <div style={{ fontSize: 12.5, color: "var(--muted)" }}>NT$ {Number(r.price).toLocaleString()} / 晚{sel && av.price > 0 ? ` · ${nights} 晚 NT$ ${av.price.toLocaleString()}` : ""}</div>}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <button type="button" className="btn btn-ghost btn-sm" disabled={full} onClick={() => setQty(r.id, (picked[r.id] || 0) - 1)}>−</button>
                              <span style={{ minWidth: 20, textAlign: "center", fontWeight: 600 }}>{picked[r.id] || 0}</span>
                              <button type="button" className="btn btn-ghost btn-sm" disabled={full || (av.maxQty != null && (picked[r.id] || 0) >= av.maxQty)} onClick={() => setQty(r.id, (picked[r.id] || 0) + 1)}>＋</button>
                            </div>
                          </div>
                        );})}
                      </div>
                    </div>
                  )}

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14 }}>
                    <div><label style={lbl}>姓名 *</label><input style={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="訂房人姓名" /></div>
                    <div><label style={lbl}>電話 *</label><input style={field} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="聯絡電話" /></div>
                  </div>
                  <div style={{ marginTop: 12 }}><label style={lbl}>Email(選填)</label><input style={field} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="收訂房通知用" /></div>
                  <div style={{ marginTop: 12 }}><label style={lbl}>備註(選填)</label><textarea style={{ ...field, minHeight: 64, resize: "vertical" }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="特殊需求、抵達時間…" /></div>

                  {err && <div style={{ color: "#c0392b", fontSize: 14, marginTop: 10 }}>{err}</div>}
                  <button className="btn btn-primary" disabled={busy} onClick={submit} style={{ marginTop: 16, width: "100%" }}>
                    {busy ? "送出中…" : `送出訂房${total > 0 ? `(約 NT$ ${total.toLocaleString()})` : ""}`}
                  </button>
                  <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 8, lineHeight: 1.6 }}>送出後民宿會確認空房並與您聯繫。偶宿不經手金流,款項直接與民宿往來;實際房價與空房以民宿確認為準。</p>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
