// SEO 結構化資料輔助
const BASE = "https://www.oi-stay.com";

// JSON-LD 安全字串化:把 < 轉義,避免資料裡含 </script> 把頁面跳脫破版。
// 所有 <script type="application/ld+json"> 的注入都該走這個,不要直接 JSON.stringify。
export function ldScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}

// 麵包屑 JSON-LD(path 為站內相對路徑,會補上網域)
export function breadcrumbLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: `${BASE}${it.path}`,
    })),
  };
}

// ItemList JSON-LD:有序清單(AI 答案引擎 / Google 偏好直接引用排名清單)。
// url 傳站內相對路徑(會補網域);image 傳已解析的絕對網址(imgUrl 處理後),空則省略。
export function itemListLd(
  name: string,
  items: { name: string; url: string; image?: string }[],
) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${BASE}${it.url}`,
      name: it.name,
      ...(it.image ? { image: it.image } : {}),
    })),
  };
}

// FAQPage JSON-LD(可提取的問答,LLM 最常直接引用)
export function faqLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}
