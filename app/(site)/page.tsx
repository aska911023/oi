import type { Metadata } from "next";
import Link from "next/link";
import Explore from "@/components/explore";
import HomeEventZone from "@/components/home-event-zone";
import { getRoomsInitial } from "@/lib/rooms";
import { getSiteSettings } from "@/lib/site-settings";

export const revalidate = 86400; // ISR:內容頁進 CDN,爬蟲/瀏覽命中快取;後台存檔走 revalidatePath("/") 即時更新

// 首頁分享卡(og:title / og:description)吃後台「首頁設定」可編輯的欄位
export async function generateMetadata(): Promise<Metadata> {
  const s = await getSiteSettings();
  const title = s.share_title || "偶宿 O! · 台灣民宿搜尋";
  const description = s.share_desc || "彙整全台民宿,包棟/親子/海景一次搜尋,看房型價格與周邊景點。";
  return {
    title: { absolute: title }, // 首頁標題不套「%s｜偶宿 O!」模板,避免品牌出現兩次
    description,
    alternates: { canonical: "/" },
    openGraph: { title, description, url: "https://www.oi-stay.com", type: "website", siteName: "偶宿 O!", locale: "zh_TW" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function Home() {
  const { rooms, total, regions, categories } = await getRoomsInitial();
  const settings = await getSiteSettings();

  return (
    <main>
      <Explore rooms={rooms} total={total} regions={regions} categories={categories} blocks={settings.blocks} searchHint={settings.search_hint} heroLayout={settings.hero_layout} heroSplitRatio={settings.hero_split_ratio} />
      <HomeEventZone />
      {regions.length > 0 && (
        <section className="shell dest-home" style={{ paddingBottom: 54 }}>
          <h2 className="serif" style={{ fontSize: 22, marginBottom: 4 }}>熱門目的地</h2>
          <p style={{ color: "var(--text-2)", marginBottom: 16, fontSize: 14.5 }}>點一個城市 → 看它的住宿、景點、餐廳、停車與地圖。</p>
          <div className="region-links">
            {regions.map((r) => <Link key={r} href={`/${encodeURIComponent(r)}`} className="region-link">{r}</Link>)}
          </div>
        </section>
      )}
    </main>
  );
}
