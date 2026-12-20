import { imgUrl } from "@/lib/img";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { sbMaybeRetry } from "@/lib/retry";
import { decodeParam, extractUuid } from "@/lib/slug";
import TripLikeButton from "@/components/trip-like-button";
import ShareLinkButton from "@/components/share-link-button";
import SaveTripButton from "@/components/save-trip-button";
import TripComments from "@/components/trip-comments";
import MediaEmbed from "@/components/media-embed";
import { TRIP_ITEM_LABEL, type Trip, type TripItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const param = decodeParam((await params).id);
  const sb = await createClient();
  const cols = "slug, title, days, nights, region, headcount, summary, is_public";
  let data = (await sb.from("trips").select(cols).eq("slug", param).maybeSingle()).data;
  if (!data) { const uuid = extractUuid(param); if (uuid) data = (await sb.from("trips").select(cols).eq("id", uuid).maybeSingle()).data; }
  if (!data) return { title: "找不到行程" };
  const t = data as Partial<Trip>;
  if (!t.is_public) return { title: t.title || "行程", robots: { index: false } }; // 私人行程不收錄
  const meta = `${t.days} 天${t.nights ? ` ${t.nights} 夜` : ""}${t.region ? " · " + t.region : ""} · ${t.headcount} 人`;
  const title = `${t.title}(${meta})`;
  const description = (t.summary || `${meta}的旅遊行程「${t.title}」。在偶宿 O! 看完整每日安排、住宿與景點，一鍵複製成自己的行程。`).slice(0, 150);
  const path = `/trips/${t.slug}`;
  return {
    title, description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, type: "article" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function TripDetail({ params }: { params: Promise<{ id: string }> }) {
  const param = decodeParam((await params).id);
  const sb = await createClient();
  // 先用乾淨 slug 查;找不到再用 UUID(相容舊連結)。連線抖動會重試。
  let data = await sbMaybeRetry<Trip>(() => sb.from("trips").select("*").eq("slug", param).maybeSingle(), "trip");
  if (!data) {
    const uuid = extractUuid(param);
    if (uuid) data = await sbMaybeRetry<Trip>(() => sb.from("trips").select("*").eq("id", uuid).maybeSingle(), "trip");
  }
  if (!data) notFound();
  const trip = data as Trip;

  const { data: { user } } = await sb.auth.getUser();
  const isOwner = !!user && trip.owner_id === user.id;
  const { count: likeCount } = await sb.from("trip_likes").select("*", { count: "exact", head: true }).eq("trip_id", trip.id);
  const isMedia = trip.kind === "media";
  const dayList = isMedia ? [] : Array.from({ length: trip.days }, (_, i) => i + 1);
  const itemsOfDay = (d: number) => (trip.items || []).filter((it: TripItem) => it.day === d);

  // 行程站點連回 entity 頁(補斷鏈):依 refId 查出各站的 region/slug,只連已上架的頁。
  const TYPE_TABLE: Record<string, string> = { stay: "stays", attraction: "attractions", food: "restaurants", parking: "parking_lots" };
  const TYPE_KIND: Record<string, string> = { stay: "hotel", attraction: "attraction", food: "restaurant", parking: "parking" };
  const idsByType: Record<string, string[]> = {};
  for (const it of (trip.items || []) as TripItem[]) {
    if (it.refId && TYPE_TABLE[it.type]) (idsByType[it.type] ||= []).push(it.refId);
  }
  const hrefMap = new Map<string, string>();
  await Promise.all(Object.entries(idsByType).map(async ([type, ids]) => {
    const uniq = Array.from(new Set(ids));
    if (!uniq.length) return;
    let q = sb.from(TYPE_TABLE[type]).select("id,slug,region").in("id", uniq).eq("published", true);
    if (type === "stay") q = q.eq("approved", true).eq("visibility", "published");
    const { data: rows } = await q;
    (rows || []).forEach((r: { id: string; slug?: string; region?: string }) => {
      if (r.region) hrefMap.set(r.id, `/${encodeURIComponent(r.region)}/${TYPE_KIND[type]}/${encodeURIComponent(r.slug || r.id)}`);
    });
  }));
  const itemHref = (it: TripItem) => {
    if (it.refId && hrefMap.get(it.refId)) return hrefMap.get(it.refId); // 住宿/景點/美食/停車 → entity 頁
    if (it.type === "rental") return "/rentals"; // 租車 → 租車瀏覽頁
    if (it.type === "station") return "/stations"; // 車站 → 車站瀏覽頁
    return undefined;
  };

  return (
      <main className="shell" style={{ paddingTop: 100, paddingBottom: 60, maxWidth: 780 }}>
        <Link href="/trips" className="lnk">← 回行程分享牆</Link>
        <div className="trip-view">
          <div className="trip-view-head">
            <div className="trip-view-headmain">
              <h1 className="serif">{trip.title}</h1>
              <p className="trip-view-meta">
                {isMedia ? "影音分享" : (
                  <>
                    {trip.days} 天{trip.nights ? ` ${trip.nights} 夜` : ""} · {trip.headcount} 人{trip.transport ? ` · ${trip.transport}` : ""}
                    {trip.budget != null ? ` · 每人 NT$${trip.budget.toLocaleString()}` : ""}{trip.region ? ` · ${trip.region}` : ""}
                  </>
                )}
              </p>
            </div>
            {!isMedia && <Link href={`/plan?load=${trip.id}`} className="btn btn-primary trip-view-cta">{isOwner ? "編輯這個行程" : "複製為我的行程規劃"}</Link>}
          </div>

          {trip.summary && <p className="trip-view-sum" style={{ whiteSpace: "pre-line" }}>{trip.summary}</p>}

          <div className="trip-view-actions">
            <span className="trip-actions" style={{ marginTop: 0, paddingTop: 0, borderTop: "none" }}>
              <TripLikeButton tripId={trip.id} count={likeCount || 0} />
              <ShareLinkButton path={`/trips/${trip.slug || trip.id}`} tripId={trip.id} />
              <SaveTripButton tripId={trip.id} />
            </span>
          </div>

          {trip.embed_urls && trip.embed_urls.length > 0 && (
            <div className="embed-list" style={{ margin: "18px 0" }}>{trip.embed_urls.map((u, i) => <MediaEmbed key={i} url={u} />)}</div>
          )}

          {dayList.map((d) => (
            <div className="tv-day" key={d}>
              <h2>Day {d}</h2>
              {itemsOfDay(d).length === 0 ? <p className="tv-empty">(未安排)</p> : (
                <ul>
                  {itemsOfDay(d).map((it) => (
                    <li key={it.id}>
                      <span className="tv-time">{it.time || "彈性"}</span>
                      <span className={"ti-type ti-" + it.type}>{TRIP_ITEM_LABEL[it.type]}</span>
                      {itemHref(it)
                        ? <Link href={itemHref(it)!} className="tv-name tv-link">{it.name}</Link>
                        : <span className="tv-name">{it.name}</span>}
                      {it.note && <span className="tv-note">— {it.note}</span>}
                      {it.image && <img className="tv-img" src={imgUrl(it.image)} alt="" />}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}

          <TripComments tripId={trip.id} policy={trip.comment_policy || "all"} ownerId={trip.owner_id} />
        </div>
      </main>
  );
}
