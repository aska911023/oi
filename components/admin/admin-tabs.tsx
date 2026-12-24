"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// 「旅遊上架」底下的分頁(民宿 + 探索景點三類 + 租車)
const GROUP = [
  { href: "/admin", label: "民宿" },
  { href: "/admin/places/attraction", label: "景點" },
  { href: "/admin/places/food", label: "餐廳" },
  { href: "/admin/places/activity", label: "娛樂" },
  { href: "/admin/places/catering", label: "外燴" },
  { href: "/admin/places/parking", label: "停車" },
  { href: "/admin/rentals", label: "租車" },
];

// 頂層大標
const TOP = [
  { href: "/admin", label: "旅遊上架", group: true },
  { href: "/admin/bookings", label: "訂房" },
  { href: "/admin/members", label: "會員資料" },
  { href: "/admin/vendors", label: "業者審核" },
  { href: "/admin/claims", label: "認領審核" },
  { href: "/admin/partners", label: "業者名單" },
  { href: "/admin/partnerships", label: "異業合作" },
  { href: "/admin/events", label: "活動" },
  { href: "/admin/vouchers", label: "票券" },
  { href: "/admin/circles", label: "好康圈" },
  { href: "/admin/ads", label: "活動廣告" },
  { href: "/admin/creators", label: "創作者" },
  { href: "/admin/plans", label: "方案設定" },
  { href: "/admin/site", label: "首頁設定" },
  { href: "/admin/analytics", label: "數據" },
];

export default function AdminTabs({ bookingLive = false }: { bookingLive?: boolean }) {
  const path = usePathname();
  const inGroup =
    path === "/admin" || path.startsWith("/admin/places") || path.startsWith("/admin/rentals");
  // 線上訂房總開關關閉時,後台也先藏「訂房」
  const top = bookingLive ? TOP : TOP.filter((t) => t.href !== "/admin/bookings");

  return (
    <>
      <nav className="admin-tabs">
        {top.map((t) => {
          const on = t.group ? inGroup : path.startsWith(t.href);
          return (
            <Link key={t.href} href={t.href} className={on ? "on" : ""}>{t.label}</Link>
          );
        })}
      </nav>
      {inGroup && (
        <nav className="admin-subtabs">
          {GROUP.map((t) => {
            const on = t.href === "/admin" ? path === "/admin" : path.startsWith(t.href);
            return (
              <Link key={t.href} href={t.href} className={on ? "on" : ""}>{t.label}</Link>
            );
          })}
        </nav>
      )}
    </>
  );
}
