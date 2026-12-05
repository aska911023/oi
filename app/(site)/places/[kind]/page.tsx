import { notFound } from "next/navigation";
import PlacesExplore from "@/components/places-explore";
import { getPlaceInitial } from "@/lib/places";
import { POI_KINDS, type PoiKind } from "@/lib/types";

export const revalidate = 86400; // ISR

export function generateStaticParams() {
  return POI_KINDS.map((k) => ({ kind: k.slug }));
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
