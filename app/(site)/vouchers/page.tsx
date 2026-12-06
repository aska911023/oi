import type { Metadata } from "next";
import VouchersExplore from "@/components/vouchers-explore";
import { getVouchersInitial } from "@/lib/vouchers";

export const revalidate = 3600; // ISR;後台存檔走 revalidateVouchers 即時更新

export const metadata: Metadata = {
  title: "票券 · 免費好康券",
  description: "偶宿一宿一圈免費好康券——領了到店出示即可使用。民宿、咖啡、餐廳與在地體驗的順路優惠一次看。",
  alternates: { canonical: "/vouchers" },
};

export default async function VouchersPage() {
  const vouchers = await getVouchersInitial();
  return <VouchersExplore vouchers={vouchers} />;
}
