-- 公開:每張已上架券的「已領取數」(只回數字,無個資),給前台判斷「本檔已領完」
create or replace function public.voucher_claim_counts()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(id, cnt), '{}'::jsonb) from (
    select v.id, count(c.id)::int cnt
    from public.vouchers v left join public.voucher_claims c on c.voucher_id = v.id
    where v.published and v.approved
    group by v.id
  ) t;
$$;
