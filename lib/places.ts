import { unstable_cache } from "next/cache";
import { hasSupabase } from "./stays";
import { createPublicClient } from "./supabase/public";
import { sbRetry } from "./retry";
import { KIND_TABLE } from "./places-config";
import type { Place, PoiKind } from "./types";

export * from "./places-config";

const PAGE = 24;

async function _placeInitial(kind: PoiKind) {
  if (!hasSupabase()) return { places: [] as Place[], total: 0, regions: [] as string[] };
  const sb = createPublicClient();
  const table = KIND_TABLE[kind];
  // 失敗重試、失敗不快取空值(保留 count 當總數)
  const { data, count } = await sbRetry<Place[]>(() => sb.from(table).select("*", { count: "exact" })
    .eq("published", true).order("has_image", { ascending: false }).order("featured", { ascending: false }).order("created_at", { ascending: false }).range(0, PAGE - 1), "places:" + kind);
  const total = count ?? 0;
  let regions: string[] = [];
  if (total) {
    const { data: rg } = await sb.from(table).select("region").eq("published", true);
    regions = Array.from(new Set((rg || []).map((r: { region: string }) => r.region)));
  }
  return { places: data as Place[], total, regions };
}

export function getPlaceInitial(kind: PoiKind) {
  return unstable_cache(() => _placeInitial(kind), ["place-initial", kind], { tags: ["pois"], revalidate: 86400 })();
}

// 有在賣(已發布)民宿的地區集合 — 用來決定據點頁是否值得被索引(周邊要支撐住宿才收錄)
async function _stayRegions(): Promise<string[]> {
  if (!hasSupabase()) return [];
  try {
    const sb = createPublicClient();
    const { data } = await sb.from("stays").select("region").eq("published", true).eq("approved", true).eq("visibility", "published");
    return Array.from(new Set((data || []).map((r: { region: string | null }) => r.region).filter(Boolean))) as string[];
  } catch { return []; }
}
export function getStayRegions() {
  return unstable_cache(_stayRegions, ["stay-regions"], { tags: ["stays"], revalidate: 86400 })();
}

// 給行程規劃器用:某分類全部已發布(名稱/地區用)
export async function getPublishedPlaces(kind: PoiKind): Promise<Place[]> {
  if (!hasSupabase()) return [];
  try {
    const sb = createPublicClient();
    const { data } = await sb.from(KIND_TABLE[kind]).select("*").eq("published", true).order("has_image", { ascending: false }).order("created_at", { ascending: false });
    return (data || []) as Place[];
  } catch {
    return [];
  }
}
