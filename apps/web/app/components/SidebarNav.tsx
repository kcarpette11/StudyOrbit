
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navigation = [
  { href: "/", label: "Overview", icon: "◉" },
  { href: "/explore", label: "Study spots", icon: "⌖" },
  { href: "/planner", label: "Plan a study day", icon: "＋" },
  { href: "/itineraries", label: "My itineraries", icon: "▤" },
  { href: "/preferences", label: "Preferences", icon: "⚙" },
];

export default function SidebarNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main navigation"
      className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0"
    >
      {navigation.map((item) => {
        const isActive =
          item.href === "/"
            ? pathname === "/"
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-3 text-sm transition ${
              isActive
                ? "bg-white/15 font-semibold text-white ring-1 ring-white/10"
                : "text-slate-300 hover:bg-white/10 hover:text-white"
            }`}
          >
            <span className="w-5 text-center text-lg text-[#b5c9ad]">
              {item.icon}
            </span>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
