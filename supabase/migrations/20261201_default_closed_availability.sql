-- 房況改「預設關房」:沒有 room_availability 列(或列 closed=true)= 當天不可訂。
-- 業者要用「整段開放」建立 closed=false 的列,才會開放該日線上訂房。

create or replace function public.booking_availability(p_stay_id uuid, p_check_in date, p_check_out date)
returns table(room_type_id uuid, available integer, closed boolean, price numeric)
language plpgsql stable security definer set search_path to 'public'
as $$
declare rt record; d date; v_rc boolean; v_rinv int; v_rpo numeric;
  v_inv int; v_booked int; v_cap int; v_closed boolean; v_price numeric;
begin
  if p_check_in is null or p_check_out is null or p_check_out <= p_check_in then return; end if;
  for rt in select rtp.id, rtp.price, rtp.rooms_total, rtp.kind from public.room_types rtp
            where rtp.stay_id = p_stay_id and rtp.published loop
    v_cap := null; v_closed := false; v_price := 0;
    for d in select gs::date from generate_series(p_check_in::timestamp, (p_check_out - 1)::timestamp, interval '1 day') gs loop
      select ra.closed, ra.inventory, ra.price_override into v_rc, v_rinv, v_rpo
        from public.room_availability ra where ra.room_type_id = rt.id and ra.date = d;
      if not found or coalesce(v_rc, false) then
        v_closed := true;                          -- 預設關房 / 明確關房 → 整段不可訂
        v_price := v_price + coalesce(rt.price, 0);
        continue;
      end if;
      v_price := v_price + coalesce(v_rpo, rt.price, 0);
      v_inv := coalesce(v_rinv, rt.rooms_total, case when rt.kind='whole' then 1 else null end);
      if v_inv is not null then
        select coalesce(sum(br.qty), 0) into v_booked
          from public.booking_rooms br join public.bookings b on b.id = br.booking_id
          where br.room_type_id = rt.id and b.check_in <= d and b.check_out > d
            and b.status in ('pending','confirmed','deposit_reported','booked','checked_in');
        v_cap := least(coalesce(v_cap, v_inv - v_booked), v_inv - v_booked);
      end if;
    end loop;
    room_type_id := rt.id;
    available := case when v_cap is null then null else greatest(v_cap, 0) end;
    closed := v_closed;
    price := v_price;
    return next;
  end loop;
end $$;

create or replace function public.stay_day_availability(p_stay_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare d date; rt record; v_rc boolean; v_rinv int; v_rpo numeric; v_inv int; v_booked int;
  v_open boolean; v_price numeric; v_min numeric; res jsonb := '[]'::jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from then return '[]'::jsonb; end if;
  if p_to > p_from + 120 then p_to := p_from + 120; end if;
  for d in select gs::date from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') gs loop
    v_open := false; v_min := null;
    for rt in select rtp.id, rtp.price, rtp.rooms_total, rtp.kind from public.room_types rtp
              where rtp.stay_id = p_stay_id and rtp.published loop
      select ra.closed, ra.inventory, ra.price_override into v_rc, v_rinv, v_rpo
        from public.room_availability ra where ra.room_type_id = rt.id and ra.date = d;
      if not found or coalesce(v_rc, false) then continue; end if;  -- 預設關房:沒開放此日 → 跳過
      v_inv := coalesce(v_rinv, rt.rooms_total, case when rt.kind='whole' then 1 else null end);
      if v_inv is not null then
        select coalesce(sum(br.qty),0) into v_booked
          from public.booking_rooms br join public.bookings b on b.id = br.booking_id
          where br.room_type_id = rt.id and b.check_in <= d and b.check_out > d
            and b.status in ('pending','confirmed','deposit_reported','booked','checked_in');
        if v_inv - v_booked <= 0 then continue; end if;
      end if;
      v_open := true;
      v_price := coalesce(v_rpo, rt.price, 0);
      if v_min is null or v_price < v_min then v_min := v_price; end if;
    end loop;
    res := res || jsonb_build_object('d', to_char(d,'YYYY-MM-DD'), 'open', v_open, 'price', v_min);
  end loop;
  return res;
end $$;

-- 另: create_booking 的每晚檢查已同步改為「沒有 room_availability 列(not found)或 closed=true → raise 關房」,
--     以 pg_get_functiondef 原樣取出、僅替換該條件行後 CREATE OR REPLACE(保留原中文錯誤訊息),故不在此重貼全文。
