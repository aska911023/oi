-- #1 每日房況(消費者訂房日曆用):回傳區間內每一天「是否還有房、最低價」,跨房型彙整。
--     消費者讀不到 bookings(RLS),故用 DEFINER 在伺服器端算,只吐彙整後的 open/price,不洩漏私密訂單。
create or replace function public.stay_day_availability(p_stay_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare d date; rt record; av record; v_inv int; v_booked int;
  v_open boolean; v_price numeric; v_min numeric; res jsonb := '[]'::jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from then return '[]'::jsonb; end if;
  if p_to > p_from + 120 then p_to := p_from + 120; end if; -- 上限 120 天,控成本
  for d in select gs::date from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') gs loop
    v_open := false; v_min := null;
    for rt in select rtp.id, rtp.price, rtp.rooms_total, rtp.kind from public.room_types rtp
              where rtp.stay_id = p_stay_id and rtp.published loop
      select ra.closed, ra.inventory, ra.price_override into av
        from public.room_availability ra where ra.room_type_id = rt.id and ra.date = d;
      if coalesce(av.closed, false) then continue; end if;
      v_inv := coalesce(av.inventory, rt.rooms_total, case when rt.kind='whole' then 1 else null end);
      if v_inv is not null then
        select coalesce(sum(br.qty),0) into v_booked
          from public.booking_rooms br join public.bookings b on b.id = br.booking_id
          where br.room_type_id = rt.id and b.check_in <= d and b.check_out > d
            and b.status in ('pending','confirmed','deposit_reported','booked','checked_in');
        if v_inv - v_booked <= 0 then continue; end if; -- 這房型當天滿了
      end if;
      v_open := true;
      v_price := coalesce(av.price_override, rt.price, 0);
      if v_min is null or v_price < v_min then v_min := v_price; end if;
    end loop;
    res := res || jsonb_build_object('d', to_char(d,'YYYY-MM-DD'), 'open', v_open, 'price', v_min);
  end loop;
  return res;
end $$;

-- #2 聊天對方名稱:回傳「相對於我的另一方」id 與顯示名。消費者看到民宿名、業者看到房客的使用者名稱。
--     profiles 只准看自己(RLS),故 DEFINER 取對方 display_name;僅限該對話的參與者可呼叫。
create or replace function public.conversation_peer(p_conv_id uuid)
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare c record; me uuid := auth.uid(); peer uuid; nm text;
begin
  select vendor_id, customer_id, stay_id into c from public.conversations where id = p_conv_id;
  if c is null then return null; end if;
  if not (me = c.vendor_id or me = c.customer_id or public.is_admin()) then
    raise exception '無權限';
  end if;
  if me = c.vendor_id then
    peer := c.customer_id;
    select coalesce(nullif(trim(display_name),''), nullif(trim(full_name),''), '旅客') into nm
      from public.profiles where id = c.customer_id;
  else
    peer := c.vendor_id;
    select name into nm from public.stays where id = c.stay_id;  -- 業者對房客=以民宿名顯示
    nm := coalesce(nullif(trim(nm),''), '民宿');
  end if;
  return jsonb_build_object('peer_id', peer, 'peer_name', coalesce(nm,'對方'));
end $$;
