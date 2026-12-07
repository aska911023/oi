-- 指定日期區間的全站數據(給「選月份匯出」用;含整個 p_to 當天)。結構同 admin_stats。
create or replace function public.admin_stats_range(p_from date, p_to date)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  with ev as (
    select * from public.events
    where created_at >= p_from::timestamptz and created_at < (p_to + 1)::timestamptz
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
