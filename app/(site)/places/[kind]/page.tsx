import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PlacesExplore from "@/components/places-explore";
import { getPlaceInitial } from "@/lib/places";
import { POI_KINDS, type PoiKind } from "@/lib/types";

export const revalidate = 86400; // ISR

export function generateStaticParams() {
  return POI_KINDS.map((k) => ({ kind: k.slug }));
}

// 全台分類總覽:補標題/描述;該分類全台 0 筆時 noindex,避免空頁被收錄。
export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }): Promise<Metadata> {
  const { kind } = await params;
  const meta = POI_KINDS.find((k) => k.slug === kind);
  if (!meta) return {};
  const base: Metadata = {
    title: `${meta.label}總覽｜偶宿 O! Oi Stay`,
    description: `精選宜蘭與鄰近地區的${meta.label},依地區瀏覽,順路安排你的旅程。`,
  };
  try {
    const { total } = await getPlaceInitial(meta.kind as PoiKind);
    if (!total) base.robots = { index: false, follow: true };
  } catch { /* 保守:查不到仍可索引 */ }
  return base;
}

export default async function PlacesPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const meta = POI_KINDS.find((k) => k.slug === kind);
  if (!meta) notFound();

  const { places, total, regions } = await getPlaceInitial(meta.kind as PoiKind);

  return (
    <main>
      <PlacesExplore places={places} total={total} kind={meta.kind as PoiKind} regions={regions} />
    </main>
  );
}
