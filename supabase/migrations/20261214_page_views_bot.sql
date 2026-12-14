-- 流量洗乾淨:page_views 記 UA + 機器人旗標;統計自動排除機器人。
-- 偵測靠「客戶端 navigator.webdriver 提示」+「UA regex」雙重;抓不到偽裝完美的 stealth 爬蟲,但誠實 UA / 自動化框架都擋得掉。
-- 既有歷史列沒 UA 無法回溯分類(is_bot 預設 false 當人算),之後新流量才乾淨;6 個月後舊髒資料自然汰除。
alter table public.page_views add column if not exists ua text;
alter table public.page_views add column if not exists is_bot boolean not null default false;
create index if not exists page_views_human_idx on public.page_views(created_at desc) where not is_bot;

-- log_page_view 擴充參數(p_ua / p_bot 有預設 → 舊的 3 參數呼叫仍相容)。改參數個數要先 DROP 舊版。
drop function if exists public.log_page_view(text, text, text);
create or replace function public.log_page_view(
  p_path text, p_ref text default '', p_session text default null, p_ua text default '', p_bot boolean default false
) returns void language plpgsql security definer set search_path = public as $$
declare v_src text := 'direct'; v_host text; v_bot boolean;
begin
  if p_path ~ '^/(admin|vendor|account|me|login)' then return; end if;
  v_host := lower(coalesce(p_ref,''));
  if v_host = '' or v_host like '%oi-stay.com%' then v_src := 'direct';
  elsif v_host ~ '(google|bing|yahoo|duckduckgo|baidu|yandex|ecosia)' then v_src := 'search';
  elsif v_host ~ '(instagram|facebook|fb\.com|fb\.me|t\.co|twitter|x\.com|line\.|tiktok|youtube|youtu\.be|threads|pinterest)' then v_src := 'social';
  else v_src := 'referral';
  end if;
  -- 機器人:客戶端自動化旗標,或 UA 命中爬蟲/監控/無頭瀏覽器特徵
  v_bot := coalesce(p_bot, false)
    or coalesce(p_ua,'') ~* '(bot|crawl|spider|headless|puppeteer|playwright|selenium|phantom|python|curl|wget|scrapy|go-http|java/|okhttp|node-fetch|axios|bytespider|lighthouse|pingdom|uptime|monitor|vercel-screenshot)';
  insert into public.page_views(path, source, referrer, session_id, ua, is_bot)
  values (left(p_path,300), v_src, left(p_ref,500), left(p_session,100), left(p_ua,400), v_bot);
end;
$$;
revoke all on function public.log_page_view(text, text, text, text, boolean) from public;
grant execute on function public.log_page_view(text, text, text, text, boolean) to anon, authenticated;

-- traffic_stats:全部排除機器人,另回 bot_sessions 讓後台知道排掉多少。
create or replace function public.traffic_stats(p_days int default 30)
returns jsonb language plpgsql security definer set search_path = public as $$
declare since timestamptz := now() - (p_days || ' days')::interval; result jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select jsonb_build_object(
    'views',        (select count(*) from page_views where created_at >= since and not is_bot),
    'sessions',     (select count(distinct session_id) from page_views where created_at >= since and not is_bot),
    'bot_sessions', (select count(distinct session_id) from page_views where created_at >= since and is_bot),
    'by_source', (select coalesce(jsonb_agg(jsonb_build_object('source',source,'sessions',s) order by s desc),'[]'::jsonb)
                  from (select source, count(distinct session_id) s from page_views where created_at >= since and not is_bot group by source) a),
    'top_pages', (select coalesce(jsonb_agg(jsonb_build_object('path',path,'views',v) order by v desc),'[]'::jsonb)
                  from (select path, count(*) v from page_views where created_at >= since and not is_bot group by path order by count(*) desc limit 15) b),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day',d,'views',v) order by d),'[]'::jsonb)
              from (select date_trunc('day',created_at)::date d, count(*) v from page_views where created_at >= since and not is_bot group by 1) c)
  ) into result;
  return result;
end;
$$;
revoke all on function public.traffic_stats(int) from public;
grant execute on function public.traffic_stats(int) to authenticated;
