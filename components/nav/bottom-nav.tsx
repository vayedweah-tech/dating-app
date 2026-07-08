"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/discover", label: "Discover", icon: "🔥", prefixes: ["/discover"] },
  { href: "/likes", label: "Likes", icon: "💌", prefixes: ["/likes"] },
  { href: "/matches", label: "Matches", icon: "💬", prefixes: ["/matches", "/chat"] },
  { href: "/profile/edit", label: "Profile", icon: "👤", prefixes: ["/profile", "/settings"] },
];

export function BottomNav({ unreadCount = 0 }: { unreadCount?: number }) {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-gray-100">
      <div className="max-w-lg mx-auto flex">
        {TABS.map((tab) => {
          const active = tab.prefixes.some((p) => pathname.startsWith(p));
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex-1 flex flex-col items-center py-2.5 relative ${
                active ? "text-rose-600" : "text-gray-400"
              }`}
            >
              <span className="text-xl relative">
                {tab.icon}
                {tab.label === "Matches" && unreadCount > 0 && (
                  <span className="absolute -top-1 -right-3 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </span>
              <span className="text-[10px] font-medium mt-0.5">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
