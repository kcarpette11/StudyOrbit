"use client";

// The navigation rail shown on every signed-in page, in the sign-in page's
// soot and pale lime. On small screens it becomes a top bar with the links in a
// scrollable row. `footer` holds the signed-in person and the sign-out form.
//
// Change NAV_ITEMS if your routes are named differently.

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: "M3 10.5 12 3l9 7.5M5 9v11h14V9M9 20v-6h6v6" },
  { href: "/planner", label: "Plan a study day", icon: "M3 9h18M8 2v4M16 2v4M12 12v6M9 15h6M6 4h12a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" },
  { href: "/itineraries", label: "My itineraries", icon: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01" },
  { href: "/explore", label: "Explore spots", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z" },
  { href: "/preferences", label: "Preferences", icon: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" },
];

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dafa9c]";

export function AppSidebar({ footer }: { footer?: ReactNode } = {}) {
  const pathname = usePathname() ?? "";

  return (
    <aside className="flex flex-col gap-4 border-b border-[#262626] bg-[#0f0f0f] px-3.5 py-4 text-[#a1a1a1] print:hidden lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0 lg:gap-7 lg:border-b-0 lg:border-r lg:py-6">
      <Link href="/" className={`flex items-center gap-2.5 rounded-lg px-2.5 text-white ${FOCUS}`}>
        <span aria-hidden="true" className="h-[18px] w-[18px] rounded-full border-[4.5px] border-[#dafa9c]" />
        <span className="text-[19px] font-medium tracking-[-0.02em] [font-family:'Funnel_Display',system-ui,sans-serif]">StudyOrbit</span>
      </Link>

      <nav aria-label="Main" className="-mx-1 flex gap-0.5 overflow-x-auto px-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex h-10 shrink-0 items-center gap-3 rounded-lg px-2.5 text-sm font-medium transition-colors ${FOCUS} ${
                active ? "bg-[#202020] text-white" : "hover:bg-[#161616] hover:text-white"
              }`}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={item.icon} />
              </svg>
              {item.label}
              {active && <span aria-hidden="true" className="ml-auto hidden h-1.5 w-1.5 rounded-full bg-[#dafa9c] lg:block" />}
            </Link>
          );
        })}
      </nav>

      {footer && <div className="border-t border-[#262626] px-2.5 pt-3.5 lg:mt-auto">{footer}</div>}
    </aside>
  );
}
