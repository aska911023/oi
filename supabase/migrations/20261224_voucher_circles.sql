-- 好康圈(voucher circles):後台策展的「票券主題包」。方案 A —— admin 手挑券組成一個圈,
-- 產生 /circles/{slug} 公開頁(吃 AEO ItemList)。純編輯用途,無 per-vendor 擁有權。
create table if not exists public.voucher_circles (
  id          uuid primary key default gen_random_uuid(),
  slug        text unique not null,
  title       text not null,
  subtitle    text,
  image       text,                       -- 封面(選填)
  region      text,                       -- 地區(選填,給 SEO/篩選)
  voucher_ids uuid[] not null default '{}',-- 成員票券(陣列順序 = 顯示順序)
  published   boolean not null default false,
  sort        int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.voucher_circles enable row level security;

-- 讀:已上架公開,或 admin 全看(與 vouchers 一致)
drop policy if exists voucher_circles_read on public.voucher_circles;
create policy voucher_circles_read on public.voucher_circles
  for select using (published or is_admin());

-- 寫:僅 admin(策展用)
drop policy if exists voucher_circles_admin on public.voucher_circles;
create policy voucher_circles_admin on public.voucher_circles
  for all using (is_admin()) with check (is_admin());

grant select on public.voucher_circles to anon, authenticated;
grant insert, update, delete on public.voucher_circles to authenticated;
