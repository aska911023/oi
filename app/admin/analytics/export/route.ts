import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildAnalyticsXlsx, type TierRow, type TopRow, type Totals } from "@/lib/analytics-xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RANGES: Record<number, string> = { 0: "今日", 7: "近 7 天", 30: "近 30 天", 90: "近 90 天", 180: "近半年" };
const ORDER: Record<string, number> = { flagship: 0, featured: 1, free: 2 };

export async function GET(req: NextRequest) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));
  const { data: profile } = await sb.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "admin") return new NextResponse("Forbidden", { status: 403 });

  // 可選 ?month=YYYY-MM:匯出「指定月份」整月(存檔用);否則用 ?days= 近 N 天
  const month = req.nextUrl.searchParams.get("month");
  let s: { totals?: Totals; tiers?: TierRow[]; top?: TopRow[] };
  let rangeLabel: string;
  if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    const [y, m] = month.split("-").map(Number);
    const from = `${month}-01`;
    const to = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
    const { data } = await sb.rpc("admin_stats_range", { p_from: from, p_to: to });
    s = (data || {}) as typeof s;
    rangeLabel = `${y}年${m}月`;
  } else {
    const rawDays = req.nextUrl.searchParams.get("days");
    const daysParam = rawDays === null ? 30 : Number(rawDays);
    const days = daysParam in RANGES ? daysParam : 30;
    const { data } = await sb.rpc("admin_stats", { p_days: days });
    s = (data || {}) as typeof s;
    rangeLabel = RANGES[days] || `近 ${days} 天`;
  }
  const totals = s.totals || { views: 0, click_web: 0, click_map: 0, shares: 0, saves: 0 };
  const tiers = (s.tiers || []).slice().sort((a, b) => (ORDER[a.ad_tier] ?? 9) - (ORDER[b.ad_tier] ?? 9));
  const top = s.top || [];

  const buf = await buildAnalyticsXlsx(rangeLabel, totals, tiers, top);
  const fname = encodeURIComponent(`偶宿數據_${rangeLabel.replace(/\s/g, "")}.xlsx`);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${fname}`,
      "Cache-Control": "no-store",
    },
  });
}
