-- 票券期間成效:指定時間窗的曝光/導流/領取/核銷彙總(給「期間比較」用,前端叫兩次比本期 vs 上期)。
-- admin 看全站,業者只算自己的券。曝光/導流看事件 created_at;領取看 claimed_at;核銷看 used_at。
create or replace function public.voucher_stats_range(p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'views', (
      select count(*) from public.events e
      where e.type = 'voucher_view' and e.created_at >= p_from and e.created_at < p_to
        and exists (select 1 from public.vouchers v where v.id::text = e.meta->>'voucher_id'
                      and (public.is_admin() or v.owner_id = auth.uid()))
    ),
    'store_clicks', (
      select count(*) from public.events e
      where e.type = 'voucher_click_store' and e.created_at >= p_from and e.created_at < p_to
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
