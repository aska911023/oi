import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeParam } from "@/lib/slug";
import { getCircleBySlug, getCircleVouchers } from "@/lib/circles";
import { itemListLd, breadcrumbLd, ldScript } from "@/lib/seo";
import { imgUrl } from "@/lib/img";
import VouchersExplore from "@/components/vouchers-explore";

export const revalidate = 3600; // ISR;後台存檔走 revalidateCircles 即時更新

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = decodeParam((await params).slug);
  const circle = await getCircleBySlug(slug);
  if (!circle) return { title: "找不到好康圈" };
  const title = `${circle.title}｜偶宿 O! 好康圈`;
  const description = (circle.subtitle || `${circle.title}——偶宿 O! 精選的一組免費好康券,領了到店出示即可使用。`).slice(0, 150);
  const canonical = `/circles/${encodeURIComponent(slug)}`;
  const base: Metadata = { title, description, alternates: { canonical }, openGraph: { title, description, url: canonical, type: "website" } };
  // 圈內沒有有效票券時 noindex,避免空頁
  const vouchers = await getCircleVouchers(circle.voucher_ids);
  if (vouchers.length === 0) base.robots = { index: false, follow: true };
  return base;
}

export default async function CirclePage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = decodeParam((await params).slug);
  const circle = await getCircleBySlug(slug);
  if (!circle) notFound();
  const vouchers = await getCircleVouchers(circle.voucher_ids);

  const listLd = vouchers.length
    ? itemListLd(circle.title, vouchers.map((v) => ({
        name: `${v.title} · ${v.store_name}`,
        url: `/vouchers/${v.id}`,
        image: imgUrl(v.image || "") || undefined,
      })))
    : null;
  const crumbLd = breadcrumbLd([
    { name: "偶宿 O!", path: "/" },
    { name: "票券", path: "/vouchers" },
    { name: circle.title, path: `/circles/${encodeURIComponent(slug)}` },
  ]);

  return (
    <>
      {listLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(listLd) }} />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldScript(crumbLd) }} />
      <VouchersExplore
        vouchers={vouchers}
        heading={circle.title}
        intro={circle.subtitle || "偶宿 O! 精選的一組免費好康券,領了到店出示即可使用 🎟️"}
        hideTabs
      />
    </>
  );
}
