import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getRoomsByRegion, STAY_THEMES } from "@/lib/rooms";
import { isCity, ENTITY_KIND, stayHref, placeHref, getStayBySlug, getPlaceBySlug } from "@/lib/city";
import { getStayRegions } from "@/lib/places";
import { createPublicClient } from "@/lib/supabase/public";
import { decodeParam } from "@/lib/slug";
import { itemListLd, ldScript } from "@/lib/seo";
import { imgUrl } from "@/lib/img";
import RoomTile from "@/components/room-tile";
import StayDetail from "@/components/stay-detail";
import PlaceDetail from "@/components/place-detail";
import CitySeoLinks from "@/components/city-seo-links";
import type { PoiKind, Stay, Place } from "@/lib/types";

export const revalidate = 86400; // ISR:民宿/景點詳情頁(SEO 大宗)進 CDN;後台改資料最多 5 分鐘生效

// 預產所有已發布的民宿/景點/美食/停車詳情頁(主題長尾頁靠 dynamicParams 首訪時即時產生並快取)。
// build 時抓 DB 失敗則回空陣列,頁面改為首訪即時產生,不讓 build 失敗。
export async function generateStaticParams() {
  try {
    const sb = createPublicClient();
    const out: { city: string; seg: string; sub: string }[] = [];
    const { data: stays } = await sb.from("stays").select("slug, id, region").eq("published", true).eq("approved", true).eq("visibility", "published");
    for (const s of (stays || []) as { slug?: string; id: string; region?: string }[]) if (s.region) out.push({ city: s.region, seg: "hotel", sub: s.slug || s.id });
    for (const [table, seg] of [["attractions", "attraction"], ["restaurants", "restaurant"], ["parking_lots", "parking"], ["activities", "activity"], ["caterings", "catering"]] as const) {
      const { data } = await sb.from(table).select("slug, id, region").eq("published", true);
      for (const p of (data || []) as { slug?: string; id: string; region?: string }[]) if (p.region) out.push({ city: p.region, seg, sub: p.slug || p.id });
    }
    return out;
  } catch { return []; }
}

// /{city}/hotels/{主題}      → 住宿主題長尾頁
// /{city}/hotel/{slug}       → 民宿詳情
// /{city}/{attraction|restaurant|parking}/{slug} → 景點/美食/停車 詳情
const themeByCat = (cat: string) => STAY_THEMES.find((t) => t.cat === cat);
const KIND_LABEL: Record<PoiKind, string> = { attraction: "景點", food: "餐廳", parking: "停車", activity: "娛樂", catering: "外燴" };
const firstImg = (image?: string, images?: string[]) => (images && images[0]) || image || undefined;

export async function generateMetadata({ params }: { params: Promise<{ city: string; seg: string; sub: string }> }): Promise<Metadata> {
  const { city: rawCity, seg, sub } = await params;
  const city = decodeParam(rawCity);
  if (!isCity(city)) return { title: "找不到頁面" };
  const slug = decodeParam(sub);

  if (seg === "hotels") {
    const t = themeByCat(slug);
    if (!t) return { title: "找不到頁面" };
    const title = `${city}${t.name}推薦`;
    const description = `精選${city}${t.name} —— 偶宿 O! 整理${city}的${t.name},一站看齊,直接前往民宿官方訂房管道。`;
    const canonical = `/${encodeURIComponent(city)}/hotels/${encodeURIComponent(t.cat)}`;
    return { title, description, alternates: { canonical }, openGraph: { title: `${title}｜偶宿 O!`, description, url: canonical, type: "website" } };
  }

  if (seg === "hotel") {
    const s = await getStayBySlug(slug);
    if (!s) return { title: "找不到民宿" };
    const place = `${s.region || ""}${s.town || ""}`;
    const title = `${s.name} · ${place}${s.category || "民宿"}`;
    const description = (s.description || `位於${place}的${s.category || "民宿"}「${s.name}」。在偶宿 O! 看房型、價格與周邊景點,一鍵聯繫訂房。`).slice(0, 150);
    const img = firstImg(s.image, s.images);
    const canonical = stayHref(s.region, s.slug || s.id);
    return { title, description, alternates: { canonical }, openGraph: { title, description, url: canonical, type: "website", images: img ? [img] : undefined }, twitter: { card: "summary_large_image", title, description, images: img ? [img] : undefined } };
  }

  const kind = ENTITY_KIND[seg];
  if (kind) {
    const p = await getPlaceBySlug(kind, slug);
    if (!p) return { title: "找不到頁面" };
    const where = `${p.region || ""}${p.town || ""}`;
    const title = `${p.name} · ${where}${KIND_LABEL[kind]}`;
    const description = (p.description || `位於${where}的${KIND_LABEL[kind]}「${p.name}」。偶宿 O! 整理地址、營業資訊與周邊住宿,帶你順路一起玩。`).slice(0, 150);
    const img = firstImg(p.image, p.images);
    const canonical = placeHref(kind, p.region, p.slug || p.id);
    const meta: Metadata = { title, description, alternates: { canonical }, openGraph: { title, description, url: canonical, type: "website", images: img ? [img] : undefined } };
    // SEO 收斂(功能面):據點是住宿的「周邊配角」——只有「同地區有在賣的民宿」且「有實質描述」才開放索引;
    // 否則 noindex,follow(站內照常當周邊顯示,不丟使用價值,也不讓脫鉤/薄頁拖累主題權重)。
    const stayRegions = await getStayRegions();
    const supported = !!p.region && stayRegions.includes(p.region);
    const thin = (p.description || "").trim().length < 30;
    if (!supported || thin) meta.robots = { index: false, follow: true };
    return meta;
  }

  return { title: "找不到頁面" };
}

export default async function CityEntityPage({ params }: { params: Promise<{ city: string; seg: string; sub: string }> }) {
  const { city: rawCity, seg, sub } = await params;
  const city = decodeParam(rawCity);
  if (!isCity(city)) notFound();
  const slug = decodeParam(sub);

  // ── 住宿主題長尾 ──
  if (seg === "hotels") {
    const t = themeByCat(slug);
    if (!t) notFound();
    const { rooms, total } = await getRoomsByRegion(city, t.cat);
    // ItemList:主題長尾頁(如「宜蘭包棟民宿」)排名清單,給 AI / Google 引用
    const tseen = new Set<string>();
    const themeItems: { name: string; url: string; image?: string }[] = [];
    for (const r of rooms) {
      if (tseen.has(r.stay_id)) continue;
      tseen.add(r.stay_id);
      themeItems.push({
        name: r.stay_name,
        url: stayHref(r.region, r.stay_slug || r.stay_id),
        image: imgUrl((r.images && r.images[0]) || r.image || "") || undefined,
      });
    }
    const themeLd = themeItems.length ? itemListLd(`${city}${t.name}推薦`, themeItems) : null;
    return (
      <main className="shell" style={{ paddingTop: 100, paddingBottom: 70 }}>
        {themeLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(themeLd) }} />}
        <nav className="card-eyebrow" style={{ marginBottom: 10 }}>
          <Link href="/" className="lnk">偶宿 O!</Link> · <Link href={`/${encodeURIComponent(city)}`} className="lnk">{city}</Link> · <Link href={`/${encodeURIComponent(city)}/hotels`} className="lnk">住宿</Link>
        </nav>
        <h1 className="serif" style={{ fontSize: 30, marginBottom: 8 }}>{city}{t.name}推薦</h1>
        <p style={{ color: "var(--text-2)", maxWidth: 740, lineHeight: 1.7, marginBottom: 26 }}>
          想在{city}找{t.name}?偶宿 O! 整理了 {total} 間{city}{t.name},可比較房型、人數、價格與周邊景點,挑到喜歡的直接前往民宿官方訂房管道(官網 / LINE)——不經手訂房、不收服務費。
        </p>
        {rooms.length === 0 ? (
          <div className="empty">{city}目前還沒有{t.name}。<Link href={`/${encodeURIComponent(city)}/hotels`} style={{ color: "var(--green)", textDecoration: "underline" }}>看全部{city}民宿 →</Link></div>
        ) : (
          <div className="cards">{rooms.map((r) => <RoomTile key={r.id} r={r} />)}</div>
        )}
        <section style={{ marginTop: 40, borderTop: "1px solid var(--border)", paddingTop: 26 }}>
          <h2 className="serif" style={{ fontSize: 20, marginBottom: 14 }}>{city} 其他民宿類型</h2>
          <div className="region-links">
            {STAY_THEMES.filter((x) => x.cat !== t.cat).map((x) => <Link key={x.cat} href={`/${encodeURIComponent(city)}/hotels/${encodeURIComponent(x.cat)}`} className="region-link">{city}{x.name}</Link>)}
            <Link href={`/${encodeURIComponent(city)}/hotels`} className="region-link">{city}全部民宿</Link>
          </div>
        </section>
        <CitySeoLinks city={city} />
      </main>
    );
  }

  // ── 民宿詳情 ──
  if (seg === "hotel") {
    const s: Stay | null = await getStayBySlug(slug);
    if (!s) notFound();
    return <StayDetail stay={s} />;
  }

  // ── 景點 / 美食 / 停車 詳情 ──
  const kind = ENTITY_KIND[seg];
  if (kind) {
    const p: Place | null = await getPlaceBySlug(kind, slug);
    if (!p) notFound();
    return <PlaceDetail place={p} kind={kind} />;
  }

  notFound();
}
