-- 票券推薦來源追蹤:成效多回「曝光(票券詳情被看)」與「導流(點『查看店家詳情』進店)」。
-- 用純量子查詢避免 join 扇出;事件記在 public.events(type=voucher_view / voucher_click_store,voucher_id 塞 meta)。
-- 回 {voucher_id:{claimed,used,views,store_clicks}}。admin 看全部,業者看自己的。
create or replace function public.voucher_stats()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(id, jsonb_build_object(
    'claimed', claimed, 'used', used, 'views', views, 'store_clicks', store_clicks
  )), '{}'::jsonb)
  from (
    select v.id,
      (select count(*) from public.voucher_claims c where c.voucher_id = v.id)::int claimed,
      (select count(*) from public.voucher_claims c where c.voucher_id = v.id and c.status = 'used')::int used,
      (select count(*) from public.events e where e.type = 'voucher_view'       and (e.meta->>'voucher_id') = v.id::text)::int views,
      (select count(*) from public.events e where e.type = 'voucher_click_store' and (e.meta->>'voucher_id') = v.id::text)::int store_clicks
    from public.vouchers v
    where public.is_admin() or v.owner_id = auth.uid()
  ) t;
$$;
revoke all on function public.voucher_stats() from public;
grant execute on function public.voucher_stats() to authenticated;

-- 加速 meta->>'voucher_id' 的票券事件查詢(只索引這兩型事件,省空間)
create index if not exists idx_events_voucher on public.events ((meta->>'voucher_id'))
  where type in ('voucher_view', 'voucher_click_store');
