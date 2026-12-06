// 偶宿圖片 Worker(Cloudflare)— R2 版
// 作用:先從 R2 bucket 讀圖(免費 10GB + egress 全免);R2 沒有的檔案才回源 Supabase storage。
//       → 可「零停機漸進搬家」:舊圖還沒搬完也照常顯示(走後備),搬完就全走 R2。
//       前台 imgUrl 不用動、DB 裡的圖片網址不用改。
//
// ── 一次性設定(在 Cloudflare 後台,只有你能做)──────────────
// 1. 左側 R2 → Create bucket,命名例如 oistay-img(記住名字)。
// 2. 進這個 Worker(oistay-img 那個)→ Settings → Variables and Bindings
//      → 新增 R2 Bucket binding:Variable name 填 BUCKET、Bucket 選 oistay-img → Save。
// 3. 這個 Worker → Edit code → 把本檔內容整個貼上 → Deploy。
//    (NEXT_PUBLIC_IMG_CDN 維持原本那個 Worker 網址,不用改。)
// 4. R2 → Manage R2 API Tokens → Create(Object Read & Write)→ 記下
//      Access Key ID / Secret Access Key / Account ID(endpoint 用)→ 傳給我做搬家+上傳。
// ──────────────────────────────────────────────────────────

const SUPABASE_PUBLIC = "https://ofknzuhkbbtegxqvzwnl.supabase.co/storage/v1/object/public";
const CACHE_TTL = 2592000; // 邊緣快取 30 天(換圖是新檔名,不會撞快取)

function finalize(resp) {
  resp.headers.set("Cache-Control", `public, max-age=${CACHE_TTL}, immutable`);
  resp.headers.set("Access-Control-Allow-Origin", "*");
  resp.headers.delete("set-cookie");
  return resp;
}

export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", { status: 405 });
    }
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "") {
      return new Response("oistay image proxy (r2)", { status: 200 });
    }
    const key = decodeURIComponent(url.pathname.replace(/^\/+/, "")); // 例:site/stay-xxx.webp

    // 1) 先讀 R2(已搬過來的圖)
    if (env.BUCKET && key) {
      try {
        if (request.method === "HEAD") {
          const head = await env.BUCKET.head(key);
          if (head) {
            const h = new Headers();
            head.writeHttpMetadata(h);
            h.set("etag", head.httpEtag);
            return finalize(new Response(null, { headers: h }));
          }
        } else {
          const obj = await env.BUCKET.get(key);
          if (obj) {
            const h = new Headers();
            obj.writeHttpMetadata(h);
            h.set("etag", obj.httpEtag);
            return finalize(new Response(obj.body, { headers: h }));
          }
        }
      } catch (e) { /* R2 出錯就往下走後備,不讓圖整個掛掉 */ }
    }

    // 2) R2 沒有 → 回源 Supabase storage(還沒搬完的舊圖),一樣吃邊緣快取
    const target = SUPABASE_PUBLIC + url.pathname + url.search;
    const res = await fetch(target, { cf: { cacheEverything: true, cacheTtl: CACHE_TTL } });
    return finalize(new Response(res.body, res));
  },
};
