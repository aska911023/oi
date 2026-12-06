-- 票券成效:每張券的領取數/核銷(使用)數。admin 看全部,業者看自己的。回 {voucher_id:{claimed,used}}
create or replace function public.voucher_stats()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(id, jsonb_build_object('claimed', claimed, 'used', used)), '{}'::jsonb)
  from (
    select v.id,
      count(c.id)::int claimed,
      count(c.id) filter (where c.status='used')::int used
    from public.vouchers v
    left join public.voucher_claims c on c.voucher_id = v.id
    where public.is_admin() or v.owner_id = auth.uid()
    group by v.id
  ) t;
$$;
