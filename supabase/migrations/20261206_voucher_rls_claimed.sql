-- 修:自己領過的券,即使下架/過領券期,仍讀得到詳情(我的票券才不會消失,已領的能用)
drop policy if exists vouchers_claimed_read on public.vouchers;
create policy vouchers_claimed_read on public.vouchers for select
  using (exists (select 1 from public.voucher_claims c where c.voucher_id = id and c.user_id = auth.uid()));
