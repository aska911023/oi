-- 票券系統 Phase 1(一宿一圈・免費好康券;免金流)
-- 券種 vouchers + 領取 voucher_claims。核銷=消費者開啟兌換(=used),店員用看的;每張券有編號。

create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  title text not null,                         -- 例:免費升級燕麥奶 / 送一杯美式
  subtitle text,                               -- 一句品項說明
  terms text,                                  -- 使用條件(平日 14-17、內用…)
  image text,
  store_kind text not null default 'stay',     -- stay/restaurant/activity/catering
  store_id uuid,                               -- 綁定店家(可空)
  store_name text not null,                    -- 店家名(顯示用)
  region text, town text,
  owner_id uuid,                               -- 發券業者(null=平台)
  claim_from date, claim_to date,              -- 領券期間
  use_from date, use_to date,                  -- 使用期限
  total_limit int,                             -- 全檔限發(null=不限)
  per_user_limit int not null default 1,       -- 每人限領
  redeem_minutes int not null default 30,      -- 開啟兌換後倒數分鐘
  published boolean not null default false,
  approved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vouchers_live_idx on public.vouchers (published, approved, claim_to);

create table if not exists public.voucher_claims (
  id uuid primary key default gen_random_uuid(),
  voucher_id uuid not null references public.vouchers(id) on delete cascade,
  user_id uuid not null,
  code text not null unique,                   -- 每張券的編號(店員看的)
  status text not null default 'claimed' check (status in ('claimed','used')),
  claimed_at timestamptz not null default now(),
  used_at timestamptz,                         -- 開啟兌換的時間(=核銷時間)
  redeem_expires_at timestamptz               -- used_at + redeem_minutes(計時器顯示用)
);
create index if not exists voucher_claims_user_idx on public.voucher_claims (user_id, claimed_at desc);
create index if not exists voucher_claims_voucher_idx on public.voucher_claims (voucher_id);

-- updated_at
drop trigger if exists vouchers_touch on public.vouchers;
create trigger vouchers_touch before update on public.vouchers
  for each row execute function public.touch_updated_at();

-- 業者送審 guard:非 admin 不能自行上架/核准,一律 pending
create or replace function public.guard_voucher() returns trigger
language plpgsql security definer set search_path to 'public' as $fn$
begin
  if public.is_admin() then return new; end if;
  new.owner_id := auth.uid();
  new.approved := false;
  new.published := false;
  return new;
end $fn$;
drop trigger if exists guard_voucher_ins on public.vouchers;
create trigger guard_voucher_ins before insert or update on public.vouchers
  for each row execute function public.guard_voucher();

-- RLS
alter table public.vouchers enable row level security;
drop policy if exists vouchers_read on public.vouchers;
create policy vouchers_read on public.vouchers for select
  using ((published and approved) or public.is_admin() or owner_id = auth.uid());
drop policy if exists vouchers_admin on public.vouchers;
create policy vouchers_admin on public.vouchers for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists vouchers_owner on public.vouchers;
create policy vouchers_owner on public.vouchers for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table public.voucher_claims enable row level security;
drop policy if exists vclaims_read on public.voucher_claims;
create policy vclaims_read on public.voucher_claims for select
  using (user_id = auth.uid() or public.is_admin()
         or exists (select 1 from public.vouchers v where v.id = voucher_id and v.owner_id = auth.uid()));
-- 寫入一律走 DEFINER RPC,不開放前端直接寫

-- 領券:檢查期間/限量/每人上限 → 產生唯一編號 → 建 claim
create or replace function public.claim_voucher(p_voucher uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare v_uid uuid := auth.uid(); v record; v_code text; v_cnt int; n int := 0;
begin
  if v_uid is null then raise exception '請先登入才能領券'; end if;
  select * into v from public.vouchers where id = p_voucher and published and approved;
  if not found then raise exception '這張券不存在或尚未開放'; end if;
  if v.claim_from is not null and current_date < v.claim_from then raise exception '還沒開始領券'; end if;
  if v.claim_to   is not null and current_date > v.claim_to   then raise exception '領券期間已結束'; end if;
  if v.total_limit is not null then
    select count(*) into v_cnt from public.voucher_claims where voucher_id = p_voucher;
    if v_cnt >= v.total_limit then raise exception '這張券已經被領完了'; end if;
  end if;
  select count(*) into v_cnt from public.voucher_claims where voucher_id = p_voucher and user_id = v_uid;
  if v_cnt >= coalesce(v.per_user_limit,1) then raise exception '你已經領過這張券了'; end if;
  loop
    v_code := 'OI' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.voucher_claims where code = v_code);
    n := n + 1; if n > 10 then raise exception '請再試一次'; end if;
  end loop;
  insert into public.voucher_claims (voucher_id, user_id, code) values (p_voucher, v_uid, v_code);
  return jsonb_build_object('code', v_code);
end $fn$;

-- 使用(開啟兌換):檢查使用期限/未用過 → 標記 used + 計時器到期時間。這一下 = 核銷/留紀錄。
create or replace function public.redeem_voucher(p_claim uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare v_uid uuid := auth.uid(); c record; v record; v_exp timestamptz;
begin
  if v_uid is null then raise exception '請先登入'; end if;
  select * into c from public.voucher_claims where id = p_claim and user_id = v_uid;
  if not found then raise exception '找不到你的票券'; end if;
  if c.status = 'used' then raise exception '這張券已經使用過了'; end if;
  select * into v from public.vouchers where id = c.voucher_id;
  if v.use_from is not null and current_date < v.use_from then raise exception '還沒到使用期間'; end if;
  if v.use_to   is not null and current_date > v.use_to   then raise exception '已超過使用期限'; end if;
  v_exp := now() + (coalesce(v.redeem_minutes,30) || ' minutes')::interval;
  update public.voucher_claims set status = 'used', used_at = now(), redeem_expires_at = v_exp where id = p_claim;
  return jsonb_build_object('ok', true, 'expires_at', v_exp, 'code', c.code, 'minutes', coalesce(v.redeem_minutes,30));
end $fn$;
