import { NextRequest, NextResponse } from "next/server";
import { AwsClient } from "aws4fetch";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 圖片上傳改存 Cloudflare R2(免費 10GB + egress 全免),取代 Supabase Storage。
//   前台顯示不變:DB 仍存 Supabase 格式網址,imgUrl 會改寫成走圖片 Worker,Worker 再從 R2 讀。
//   R2 無 RLS,所以這裡自己擋:要登入 + 角色 admin/partner/creator 才能傳。
const SUPA_PUBLIC = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "") + "/storage/v1/object/public";

export async function POST(req: NextRequest) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });
  const { data: prof } = await sb.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!prof || !["admin", "partner", "creator"].includes(prof.role)) {
    return NextResponse.json({ error: "沒有上傳權限" }, { status: 403 });
  }

  const acct = process.env.R2_ACCOUNT_ID, ak = process.env.R2_ACCESS_KEY_ID, sk = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET || "oistay-img";
  if (!acct || !ak || !sk) return NextResponse.json({ error: "R2 尚未設定" }, { status: 500 });

  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ error: "格式錯誤" }, { status: 400 }); }
  const file = form.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "缺少檔案" }, { status: 400 });
  if (file.size > 8 * 1024 * 1024) return NextResponse.json({ error: "照片太大(上限 8MB)" }, { status: 413 });

  const prefix = ((form.get("prefix") as string) || "img").replace(/[^a-z0-9_-]/gi, "").slice(0, 20) || "img";
  const ext = (file.name.split(".").pop() || "webp").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "webp";
  const mime = file.type || "image/webp";
  const path = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const key = `site/${path}`;
  const body = Buffer.from(await file.arrayBuffer());

  const aws = new AwsClient({ accessKeyId: ak, secretAccessKey: sk, region: "auto", service: "s3" });
  const endpoint = `https://${acct}.r2.cloudflarestorage.com/${bucket}/${key}`;
  const put = await aws.fetch(endpoint, {
    method: "PUT", body,
    // ★明設 content-length:R2 不收 chunked 上傳,缺長度會回 411 Length Required。
    //   aws4fetch 建 Request 帶 duplex:'half',在 Vercel runtime 會把 body 串成 chunked;
    //   content-length 屬 aws4fetch 的 UNSIGNABLE_HEADERS(不進簽章),明設只強制固定長度、不影響簽章。
    headers: { "content-type": mime, "content-length": String(body.length), "cache-control": "public, max-age=2592000, immutable" },
  });
  if (!put.ok) {
    const detail = await put.text().catch(() => "");
    console.error("[r2-upload] PUT failed", put.status, detail.slice(0, 300));
    return NextResponse.json({ error: "上傳失敗(R2 " + put.status + ")" }, { status: 502 });
  }

  // 回傳 Supabase 格式網址:imgUrl 會改寫成圖片 Worker → Worker 從 R2 讀到同一個 key
  return NextResponse.json({ url: `${SUPA_PUBLIC}/site/${path}` });
}
