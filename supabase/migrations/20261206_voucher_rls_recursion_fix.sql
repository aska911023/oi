-- 修 42P17 無限遞迴:vouchers policy 查 voucher_claims、voucher_claims policy 反查 vouchers → 互相遞迴。
-- 用 DEFINER helper 查 claim(繞過 RLS,打斷遞迴),同時修掉原本 c.voucher_id=c.id 的欄位錯誤。
create or replace function public.user_has_claim(p_voucher uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.voucher_claims where voucher_id = p_voucher and user_id = auth.uid());
$$;

drop policy if exists vouchers_claimed_read on public.vouchers;
create policy vouchers_claimed_read on public.vouchers for select
  using (public.user_has_claim(id));
