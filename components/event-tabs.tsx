"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// 「活動」區段切換:活動(/events)↔ 票券(/vouchers)。兩頁共用,票券收在活動底下。
const TABS = [
  { href: "/events", label: "活動" },
  { href: "/vouchers", label: "票券" },
];

export default function EventTabs() {
  const path = usePathname() || "";
  return (
    <div style={{ display: "inline-flex", gap: 4, padding: 4, background: "var(--bg-2, #eef1ef)", borderRadius: 999, marginBottom: 16 }}>
      {TABS.map((t) => {
        const on = path === t.href || path.startsWith(t.href + "/");
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}
            style={{ padding: "7px 20px", borderRadius: 999, fontSize: 14.5, fontWeight: 600, textDecoration: "none",
              color: on ? "#fff" : "var(--text-2, #5d706a)", background: on ? "var(--green, #17635a)" : "transparent" }}>
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
