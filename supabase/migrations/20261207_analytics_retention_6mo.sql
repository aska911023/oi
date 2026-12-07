-- 數據保留最多半年:每月1號 03:00 清掉 185 天前的瀏覽/事件紀錄(控 DB 成長)。
-- ★超過半年的年度資料,需先在後台「匯出 Excel」留檔,否則會被清掉。
create extension if not exists pg_cron;
select cron.schedule('prune-analytics-6mo', '0 3 1 * *', $$
  delete from public.page_views where created_at < now() - interval '185 days';
  delete from public.events     where created_at < now() - interval '185 days';
$$);
