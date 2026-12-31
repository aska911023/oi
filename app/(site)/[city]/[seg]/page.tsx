import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getRoomsByRegion, STAY_THEMES } from "@/lib/rooms";
import { isCity, CITIES, SECTIONS, SECTION_SET, getCityPlaces, getCityTrips, getCityMapPoints, placeHref, type Section } from "@/lib/city";
import { decodeParam } from "@/lib/slug";
import { itemListLd, ldScript } from "@/lib/seo";
import { imgUrl } from "@/lib/img";
import RoomTile from "@/components/room-tile";
import PlacesExplore from "@/components/places-explore";
import TripCard from "@/components/trip-card";
import CitySeoLinks from "@/components/city-seo-links";
import type { PoiKind } from "@/lib/types";

export const revalidate = 86400; // ISR:城市分類列表頁進 CDN

export function generateStaticParams() {
  return CITIES.flatMap((c) => SECTIONS.map((s) => ({ city: c, seg: s.seg })));
}

const SEG_META: Record<Section, { word: string; kind?: PoiKind }> = {
  hotels: { word: "民宿住宿" },
  restaurants: { word: "餐廳", kind: "food" },
  activities: { word: "娛樂", kind: "activity" },
  caterings: { word: "外燴", kind: "catering" },
  attractions: { word: "景點", kind: "attraction" },
  parking: { word: "停車場", kind: "parking" },
  itineraries: { word: "旅遊行程" },
};

function cityCrumb(city: string) {
  return (
    <nav className="card-eyebrow" style={{ marginBottom: 10 }}>
      <Link href="/" className="lnk">偶宿 O!</Link> · <Link href={`/${encodeURIComponent(city)}`} className="lnk">{city}</Link>
    </nav>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ city: string; seg: string }> }): Promise<Metadata> {
  const { city: rawCity, seg } = await params;
  const city = decodeParam(rawCity);
  if (!isCity(city) || !SECTION_SET.has(seg)) return { title: "找不到頁面" };
  const m = SEG_META[seg as Section];
  const title = `${city}${m.word}推薦`;
  const description = `精選${city}${m.word} —— 偶宿 O! 整理${city}在地${m.word}資訊,一站看齊,帶你輕鬆規劃${city}旅遊。`;
  const canonical = `/${encodeURIComponent(city)}/${seg}`;
  return { title, description, alternates: { canonical }, openGraph: { title: `${title}｜偶宿 O!`, description, url: canonical, type: "website" } };
}

function faqHotels(city: string, total: number) {
  return [
    { q: `${city}有哪些民宿可以選?`, a: `偶宿 O! 目前收錄 ${total} 間${city}民宿,涵蓋包棟、親子友善、海景度假與設計旅宿等類型,可依人數與預算篩選。` },
    { q: `${city}民宿怎麼訂房?`, a: `偶宿不經手訂房、不收服務費。在民宿頁面可直接透過官網或官方 LINE 聯繫民宿訂房,房價與空房以各民宿公告為準。` },
    { q: `${city}有包棟民宿嗎?`, a: `有。${city}可找到多間包棟方案,適合家庭出遊、朋友聚會或團體包場入住。` },
  ];
}

export default async function CitySectionPage({ params }: { params: Promise<{ city: string; seg: string }> }) {
  const { city: rawCity, seg } = await params;
  const city = decodeParam(rawCity);
  if (!isCity(city) || !SECTION_SET.has(seg)) notFound();
  const section = seg as Section;

  // ── 住宿 ──
  if (section === "hotels") {
    const { rooms, total } = await getRoomsByRegion(city);
    const faqs = faqHotels(city, total);
    // ItemList:讓 AI / Google 把這排民宿當「有序清單」引用(依 stay 去重,連到民宿頁)
    const seen = new Set<string>();
    const stayItems: { name: string; url: string; image?: string }[] = [];
    for (const r of rooms) {
      if (seen.has(r.stay_id)) continue;
      seen.add(r.stay_id);
      stayItems.push({
        name: r.stay_name,
        url: `/${encodeURIComponent(r.region)}/hotel/${encodeURIComponent(r.stay_slug || r.stay_id)}`,
        image: imgUrl((r.images && r.images[0]) || r.image || "") || undefined,
      });
    }
    const listLd = itemListLd(`${city}民宿推薦`, stayItems);
    // 可提取的事實摘要(LLM 引用事實、不引用形容詞;以目前收錄房型推算)
    const prices = rooms.map((r) => r.price).filter((p) => p > 0);
    const minP = prices.length ? Math.min(...prices) : 0;
    const maxP = prices.length ? Math.max(...prices) : 0;
    const maxCap = rooms.reduce((m, r) => Math.max(m, r.capacity || 0), 0);
    const wholeCount = new Set(rooms.filter((r) => r.kind === "whole").map((r) => r.stay_id)).size;
    // 依真資料做導讀:實際類型與鄉鎮分佈(非寫死,小城市自動降級)
    const catStays: Record<string, Set<string>> = {};
    const townStays: Record<string, Set<string>> = {};
    for (const r of rooms) {
      if (r.category) (catStays[r.category] ||= new Set()).add(r.stay_id);
      if (r.town) (townStays[r.town] ||= new Set()).add(r.stay_id);
    }
    const topCats = Object.entries(catStays).sort((a, b) => b[1].size - a[1].size).slice(0, 4).map(([c]) => c);
    const topTowns = Object.entries(townStays).sort((a, b) => b[1].size - a[1].size).slice(0, 5).map(([t]) => t);
    const catPhrase = topCats.length ? topCats.join("、") : "包棟、親子友善、海景度假與設計旅宿";
    // 導讀段:鄉鎮分佈 + 挑選建議(有資料才組句)
    const guideParts: string[] = [];
    if (topTowns.length) guideParts.push(`${city}民宿主要分布在 ${topTowns.join("、")} 一帶`);
    if (wholeCount) guideParts.push(`家庭或團體出遊,可優先看 ${wholeCount} 間包棟方案${maxCap ? `(最多可住 ${maxCap} 人)` : ""}`);
    if (minP) guideParts.push(`想控制預算,從 NT$${minP.toLocaleString()} 起的房型入手`);
    const guideText = guideParts.length ? `${guideParts.join(";")}。以下 ${total} 間皆可直接前往民宿官方管道訂房。` : "";
    const factLine = prices.length
      ? `房價約 NT$${minP.toLocaleString()} 起${maxP > minP ? `(至 NT$${maxP.toLocaleString()})` : ""}${maxCap ? `,最多可住 ${maxCap} 人` : ""}${wholeCount ? `,其中 ${wholeCount} 間可包棟` : ""}。`
      : "";
    // FAQ 用真資料補一題(房價/人數/包棟),再組 FAQPage
    if (prices.length) faqs.push({ q: `${city}民宿房價大概多少?可住幾人?`, a: `目前收錄的${city}民宿房價約 NT$${minP.toLocaleString()} 起,最多可住 ${maxCap} 人${wholeCount ? `,其中 ${wholeCount} 間可包棟` : ""}。實際房價依房型、入住日期與人數而定。` });
    const faqLd = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) };
    return (
      <main className="shell" style={{ paddingTop: 100, paddingBottom: 70 }}>
        {cityCrumb(city)}
        <h1 className="serif" style={{ fontSize: 30, marginBottom: 8 }}>{city}民宿推薦</h1>
        <p style={{ color: "var(--text-2)", maxWidth: 740, lineHeight: 1.7, marginBottom: 26 }}>
          精選 {total} 間{city}民宿,涵蓋<b>{catPhrase}</b>。偶宿 O! 直接帶你前往民宿官方訂房管道(官網 / LINE),不經手訂房、不收服務費。
        </p>
        {factLine && <p style={{ color: "var(--text-2)", maxWidth: 740, lineHeight: 1.7, marginTop: -16, marginBottom: 26, fontWeight: 600 }}>{factLine}</p>}
        {guideText && (
          <section style={{ background: "var(--surface-2,#f6f8f6)", borderRadius: 14, padding: "18px 20px", maxWidth: 740, marginBottom: 30 }}>
            <h2 className="serif" style={{ fontSize: 18, marginBottom: 8 }}>{city}民宿怎麼挑?</h2>
            <p style={{ color: "var(--text-2)", lineHeight: 1.8, margin: 0 }}>{guideText}</p>
          </section>
        )}
        {rooms.length === 0 ? (
          <div className="empty">{city}目前還沒有上架的民宿。<Link href="/" style={{ color: "var(--green)", textDecoration: "underline" }}>看看其他地區 →</Link></div>
        ) : (
          <div className="cards">{rooms.map((r) => <RoomTile key={r.id} r={r} />)}</div>
        )}
        <section style={{ marginTop: 40, borderTop: "1px solid var(--border)", paddingTop: 26 }}>
          <h2 className="serif" style={{ fontSize: 20, marginBottom: 14 }}>依類型找 {city} 民宿</h2>
          <div className="region-links">
            {STAY_THEMES.map((t) => <Link key={t.cat} href={`/${encodeURIComponent(city)}/hotels/${encodeURIComponent(t.cat)}`} className="region-link">{city}{t.name}</Link>)}
          </div>
        </section>
        <section className="faq-sec" style={{ marginTop: 46, borderTop: "1px solid var(--border)", paddingTop: 26 }}>
          <h2 className="serif" style={{ fontSize: 20, marginBottom: 14 }}>{city}民宿 常見問題</h2>
          {faqs.map((f, i) => <details className="faq-item" key={i}><summary>{f.q}</summary><p>{f.a}</p></details>)}
        </section>
        <section style={{ marginTop: 40, borderTop: "1px solid var(--border)", paddingTop: 26 }}>
          <h2 className="serif" style={{ fontSize: 20, marginBottom: 14 }}>{city}其他分類</h2>
          <div className="region-links">
            {SECTIONS.filter((s) => s.seg !== "hotels").map((s) => <Link key={s.seg} href={`/${encodeURIComponent(city)}/${s.seg}`} className="region-link">{city}{s.label}</Link>)}
          </div>
        </section>
        <CitySeoLinks city={city} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(faqLd) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(listLd) }} />
      </main>
    );
  }

  // ── 行程 ──
  if (section === "itineraries") {
    const trips = await getCityTrips(city);
    return (
      <main className="shell" style={{ paddingTop: 100, paddingBottom: 70 }}>
        {cityCrumb(city)}
        <h1 className="serif" style={{ fontSize: 30, marginBottom: 8 }}>{city}旅遊行程推薦</h1>
        <p style={{ color: "var(--text-2)", maxWidth: 740, lineHeight: 1.7, marginBottom: 26 }}>
          看看旅人怎麼玩{city} —— 住宿、景點、餐廳、停車串成一趟{city}行程,收藏後可一鍵複製成自己的規劃。
        </p>
        {trips.length === 0 ? (
          <div className="empty">{city}還沒有公開行程。<Link href="/plan" style={{ color: "var(--green)", textDecoration: "underline" }}>來規劃第一個 →</Link></div>
        ) : (
          <div style={{ maxWidth: 560, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
            {trips.map((t) => <TripCard key={t.id} trip={t} />)}
          </div>
        )}
        <section style={{ marginTop: 40, borderTop: "1px solid var(--border)", paddingTop: 26 }}>
          <div className="region-links">
            {SECTIONS.filter((s) => s.seg !== "itineraries").map((s) => <Link key={s.seg} href={`/${encodeURIComponent(city)}/${s.seg}`} className="region-link">{city}{s.label}</Link>)}
          </div>
        </section>
      </main>
    );
  }

  // ── 景點 / 美食 / 停車(places,沿用 PlacesExplore 鎖定縣市)──
  const kind = SEG_META[section].kind as PoiKind;
  const [{ places, total }, points] = await Promise.all([getCityPlaces(kind, city), getCityMapPoints(kind, city)]);
  const word = SEG_META[section].word;
  // ItemList:讓 AI / Google 把這排景點/餐廳當有序清單引用(連到各自詳情頁)
  const placeItems = places.map((p) => ({
    name: p.name,
    url: placeHref(kind, p.region, p.slug || p.id),
    image: imgUrl((p.images && p.images[0]) || p.image || "") || undefined,
  }));
  const placesLd = placeItems.length ? itemListLd(`${city}${word}推薦`, placeItems) : null;
  return (
    <main>
      {placesLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(placesLd) }} />}
      <div className="shell" style={{ paddingTop: 100 }}>
        {cityCrumb(city)}
        <h1 className="serif" style={{ fontSize: 30, marginBottom: 8 }}>{city}{word}推薦</h1>
        <p style={{ color: "var(--text-2)", maxWidth: 740, lineHeight: 1.7 }}>
          偶宿 O! 整理{city}在地{word}資訊,{total} 筆一站看齊,搭配{city}住宿一起安排更順。
        </p>
        <div className="region-links" style={{ marginTop: 14 }}>
          {SECTIONS.filter((s) => s.seg !== section).map((s) => <Link key={s.seg} href={`/${encodeURIComponent(city)}/${s.seg}`} className="region-link">{city}{s.label}</Link>)}
        </div>
      </div>
      <PlacesExplore places={places} total={total} kind={kind} lockedRegion={city} mapPoints={points} />
    </main>
  );
}
