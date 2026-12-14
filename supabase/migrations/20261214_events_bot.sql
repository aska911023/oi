-- events 表比照 page_views 洗機器人:加 ua/is_bot,log_event 擴充,所有讀 events 的統計函式一律排除機器人。
-- 偵測同 page_views(客戶端 webdriver 旗標 + UA regex)。歷史列無 UA 無法回溯(預設當人),新資料起乾淨;6個月汰除。
alter table public.events add column if not exists ua text;
alter table public.events add column if not exists is_bot boolean not null default false;
create index if not exists events_human_idx on public.events(type, created_at desc) where not is_bot;

-- log_event 擴充 p_ua/p_bot(有預設 → 舊 4 參呼叫相容)。改參數個數要先 DROP 舊版。
drop function if exists public.log_event(text, uuid, uuid, jsonb);
create or replace function public.log_event(
  p_type text, p_stay uuid default null, p_room uuid default null, p_meta jsonb default '{}'::jsonb,
  p_ua text default '', p_bot boolean default false
) returns void language plpgsql security definer set search_path to 'public' as $$
declare v_bot boolean;
begin
  if p_type is null or length(p_type) > 40 then return; end if;
  v_bot := coalesce(p_bot, false)
    or coalesce(p_ua,'') ~* '(bot|crawl|spider|headless|puppeteer|playwright|selenium|phantom|python|curl|wget|scrapy|go-http|java/|okhttp|node-fetch|axios|bytespider|lighthouse|pingdom|uptime|monitor|vercel-screenshot)';
  insert into public.events(type, stay_id, room_id, user_id, meta, ua, is_bot)
  values (p_type, p_stay, p_room, auth.uid(), coalesce(p_meta, '{}'::jsonb), left(p_ua,400), v_bot);
end $$;
revoke all on function public.log_event(text, uuid, uuid, jsonb, text, boolean) from public;
grant execute on function public.log_event(text, uuid, uuid, jsonb, text, boolean) to anon, authenticated;

-- ── 讀 events 的統計一律 and not is_bot(saved/bookings 是真人動作不處理)──

create or replace function public.admin_stats(p_days integer default 30)
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  with ev as (select * from public.events where created_at >= (case when p_days <= 0 then date_trunc('day', now()) else now() - (p_days || ' days')::interval end) and not is_bot),
  totals as (
    select
      count(*) filter (where type='stay_view')::bigint as views,
      count(*) filter (where type='click_website')::bigint as click_web,
      count(*) filter (where type='click_map')::bigint as click_map,
      count(*) filter (where type='click_share')::bigint as shares,
      (select count(*) from public.saved where created_at >= (case when p_days <= 0 then date_trunc('day', now()) else now() - (p_days || ' days')::interval end))::bigint as saves
    from ev
  ),
  top as (
    select s.name, s.ad_tier,
      count(*) filter (where e.type='stay_view')::bigint as views,
      count(*) filter (where e.type='click_website')::bigint as click_web,
      count(*) filter (where e.type='click_share')::bigint as shares,
      (select count(*) from public.saved sv where sv.stay_id=s.id and sv.created_at >= (case when p_days <= 0 then date_trunc('day', now()) else now() - (p_days || ' days')::interval end))::bigint as saves
    from public.stays s left join ev e on e.stay_id = s.id
    group by s.id, s.name, s.ad_tier
    order by views desc nulls last limit 30
  ),
  tiers as (
    select s.ad_tier,
      count(distinct s.id)::bigint as stays,
      count(*) filter (where e.type='stay_view')::bigint as views,
      count(*) filter (where e.type='click_website')::bigint as click_web,
      count(*) filter (where e.type='click_share')::bigint as shares,
      (select count(*) from public.saved sv where sv.created_at >= (case when p_days <= 0 then date_trunc('day', now()) else now() - (p_days || ' days')::interval end)
         and sv.stay_id in (select id from public.stays s2 where s2.ad_tier=s.ad_tier and s2.published and s2.visibility='published'))::bigint as saves
    from public.stays s left join ev e on e.stay_id = s.id
    where s.published and s.visibility='published'
    group by s.ad_tier
  )
  select case when exists (select 1 from public.profiles where id = auth.uid() and role='admin')
    then jsonb_build_object(
      'totals', (select to_jsonb(t) from totals t),
      'top', coalesce((select jsonb_agg(to_jsonb(x)) from top x), '[]'::jsonb),
      'tiers', coalesce((select jsonb_agg(to_jsonb(y)) from tiers y), '[]'::jsonb)
    )
    else jsonb_build_object('error','forbidden') end;
$function$;

create or replace function public.admin_stats_range(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  with ev as (
    select * from public.events
    where created_at >= p_from::timestamptz and created_at < (p_to + 1)::timestamptz and not is_bot
  ),
  totals as (
    select
      count(*) filter (where type='stay_view')::bigint as views,
      count(*) filter (where type='click_website')::bigint as click_web,
      count(*) filter (where type='click_map')::bigint as click_map,
      count(*) filter (where type='click_share')::bigint as shares,
      (select count(*) from public.saved where created_at >= p_from::timestamptz and created_at < (p_to + 1)::timestamptz)::bigint as saves
    from ev
  ),
  top as (
    select s.name, s.ad_tier,
      count(*) filter (where e.type='stay_view')::bigint as views,
      count(*) filter (where e.type='click_website')::bigint as click_web,
      count(*) filter (where e.type='click_share')::bigint as shares,
      (select count(*) from public.saved sv where sv.stay_id=s.id and sv.created_at >= p_from::timestamptz and sv.created_at < (p_to + 1)::timestamptz)::bigint as saves
    from public.stays s left join ev e on e.stay_id = s.id
    group by s.id, s.name, s.ad_tier
    order by views desc nulls last limit 30
  ),
  tiers as (
    select s.ad_tier,
      count(distinct s.id)::bigint as stays,
      count(*) filter (where e.type='stay_view')::bigint as views,
      count(*) filter (where e.type='click_website')::bigint as click_web,
      count(*) filter (where e.type='click_share')::bigint as shares,
      (select count(*) from public.saved sv where sv.created_at >= p_from::timestamptz and sv.created_at < (p_to + 1)::timestamptz
         and sv.stay_id in (select id from public.stays s2 where s2.ad_tier=s.ad_tier and s2.published and s2.visibility='published'))::bigint as saves
    from public.stays s left join ev e on e.stay_id = s.id
    where s.published and s.visibility='published'
    group by s.ad_tier
  )
  select case when exists (select 1 from public.profiles where id = auth.uid() and role='admin')
    then jsonb_build_object(
      'totals', (select to_jsonb(t) from totals t),
      'top', coalesce((select jsonb_agg(to_jsonb(x)) from top x), '[]'::jsonb),
      'tiers', coalesce((select jsonb_agg(to_jsonb(y)) from tiers y), '[]'::jsonb)
    )
    else jsonb_build_object('error','forbidden') end;
$function$;

create or replace function public.stay_event_stats(p_stay uuid, p_days integer default 30)
returns table(type text, cnt bigint) language sql stable security definer set search_path to 'public' as $function$
  select e.type, count(*)::bigint from public.events e
  where e.stay_id = p_stay and e.created_at >= now() - (p_days || ' days')::interval and not e.is_bot
    and (
      exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role = 'admin')
      or exists (select 1 from public.stays s where s.id = p_stay and s.owner_id = auth.uid())
    )
  group by e.type
$function$;

create or replace function public.stay_analytics(p_stay_id uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare v_owner uuid;
  v_from timestamptz := case when p_days <= 0 then date_trunc('day', now()) else now() - (p_days || ' days')::interval end;
  v_prev timestamptz := case when p_days <= 0 then date_trunc('day', now()) - interval '1 day' else now() - (2 * p_days || ' days')::interval end;
  v_span int := greatest(p_days, 1);
  res jsonb;
begin
  select owner_id into v_owner from public.stays where id = p_stay_id;
  if not (public.is_admin() or v_owner = auth.uid()) then raise exception '無權限查看此民宿數據'; end if;

  with ev as (select type, created_at from public.events where stay_id = p_stay_id and created_at >= v_prev and not is_bot),
  cur as (select * from ev where created_at >= v_from),
  prv as (select * from ev where created_at < v_from),
  bk as (select status, total, deposit_amount, created_at from public.bookings where stay_id = p_stay_id),
  bkc as (select * from bk where created_at >= v_from),
  d as (select generate_series(0, v_span - 1) as n)
  select jsonb_build_object(
    'days', p_days,
    'views',       (select count(*) from cur where type='stay_view'),
    'clicks_web',  (select count(*) from cur where type='click_website'),
    'clicks_line', (select count(*) from cur where type='click_line'),
    'clicks_map',  (select count(*) from cur where type='click_map'),
    'saves',       (select count(*) from public.saved where stay_id = p_stay_id),
    'bookings',    (select count(*) from bkc),
    'completed',   (select count(*) from bkc where status='booked'),
    'prev_views',    (select count(*) from prv where type='stay_view'),
    'prev_bookings', (select count(*) from bk where created_at >= v_prev and created_at < v_from),
    'revenue_booked', (select coalesce(sum(total),0) from bk where status='booked'),
    'deposit_booked', (select coalesce(sum(deposit_amount),0) from bk where status='booked'),
    'status', coalesce((select jsonb_object_agg(status, c) from (select status, count(*) c from bk group by status) z), '{}'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object(
        'd', to_char((now()::date - n), 'MM/DD'),
        'views',    (select count(*) from cur where type='stay_view' and created_at::date = (now()::date - n)),
        'bookings', (select count(*) from bkc where created_at::date = (now()::date - n))
      ) order by n desc) from d), '[]'::jsonb)
  ) into res;
  return res;
end $function$;

-- 票券成效:曝光/導流事件也排除機器人(claimed/used 來自 voucher_claims 真人動作不處理)
create or replace function public.voucher_stats()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(id, jsonb_build_object(
    'claimed', claimed, 'used', used, 'views', views, 'store_clicks', store_clicks
  )), '{}'::jsonb)
  from (
    select v.id,
      (select count(*) from public.voucher_claims c where c.voucher_id = v.id)::int claimed,
      (select count(*) from public.voucher_claims c where c.voucher_id = v.id and c.status = 'used')::int used,
      (select count(*) from public.events e where e.type = 'voucher_view'       and (e.meta->>'voucher_id') = v.id::text and not e.is_bot)::int views,
      (select count(*) from public.events e where e.type = 'voucher_click_store' and (e.meta->>'voucher_id') = v.id::text and not e.is_bot)::int store_clicks
    from public.vouchers v
    where public.is_admin() or v.owner_id = auth.uid()
  ) t;
$$;
revoke all on function public.voucher_stats() from public;
grant execute on function public.voucher_stats() to authenticated;

create or replace function public.voucher_stats_range(p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'views', (
      select count(*) from public.events e
      where e.type = 'voucher_view' and e.created_at >= p_from and e.created_at < p_to and not e.is_bot
        and exists (select 1 from public.vouchers v where v.id::text = e.meta->>'voucher_id'
                      and (public.is_admin() or v.owner_id = auth.uid()))
    ),
    'store_clicks', (
      select count(*) from public.events e
      where e.type = 'voucher_click_store' and e.created_at >= p_from and e.created_at < p_to and not e.is_bot
        and exists (select 1 from public.vouchers v where v.id::text = e.meta->>'voucher_id'
                      and (public.is_admin() or v.owner_id = auth.uid()))
    ),
    'claimed', (
      select count(*) from public.voucher_claims c join public.vouchers v on v.id = c.voucher_id
      where c.claimed_at >= p_from and c.claimed_at < p_to
        and (public.is_admin() or v.owner_id = auth.uid())
    ),
    'used', (
      select count(*) from public.voucher_claims c join public.vouchers v on v.id = c.voucher_id
      where c.status = 'used' and c.used_at >= p_from and c.used_at < p_to
        and (public.is_admin() or v.owner_id = auth.uid())
    )
  );
$$;
revoke all on function public.voucher_stats_range(timestamptz, timestamptz) from public;
grant execute on function public.voucher_stats_range(timestamptz, timestamptz) to authenticated;
