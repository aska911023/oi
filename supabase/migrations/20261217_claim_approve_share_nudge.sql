-- 認領核准通知接上「分享帶客」:把業者導到 /vendor(那裡有分享帶客卡),提示他把店家頁分享出去。
-- 僅改通知文案,其餘邏輯與現行版本一致。
create or replace function public.claim_approve(p_claim uuid)
returns text language plpgsql security definer set search_path to 'public' as $function$
declare c record; tbl text;
begin
  if not public.is_admin() then raise exception '只有管理員可核准認領'; end if;
  select * into c from public.claims where id = p_claim;
  if not found then raise exception '找不到這筆認領申請'; end if;
  tbl := case c.kind
    when 'stay' then 'stays' when 'restaurant' then 'restaurants' when 'activity' then 'activities'
    when 'catering' then 'caterings' when 'attraction' then 'attractions' when 'parking' then 'parking_lots'
    when 'rental' then 'rental_shops' when 'happening' then 'happenings' else null end;
  if tbl is null then raise exception '未知的店家類別:%', c.kind; end if;
  execute format('update public.%I set owner_id = $1 where id = $2', tbl) using c.applicant_id, c.target_id;
  update public.profiles set role = 'partner' where id = c.applicant_id and role = 'user';
  update public.claims set status = 'approved', updated_at = now() where id = p_claim;
  begin insert into public.notifications (user_id, kind, title, href)
    values (c.applicant_id, 'claim_approved',
      '你的認領「'||coalesce(nullif(c.target_name,''),'店家')||'」已通過 🎉 到業者後台把你的店家頁分享給顧客、帶客進來',
      '/vendor'); exception when others then null; end;
  return 'ok';
end $function$;
