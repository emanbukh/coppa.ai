"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { NavDrawer } from "./nav-drawer";
import { NavRail } from "./nav-rail";
import { NavBar } from "./nav-bar";
import { Icon } from "@/components/m3/icon";
import { JarvisFab } from "@/components/chat/jarvis-fab";
import { cn } from "@/lib/utils";
import type { NavItem, RecentCoursefile, NavUser } from "./nav-drawer";

export type { NavItem, RecentCoursefile, NavUser };

const NAV_ITEMS: Omit<NavItem, "active">[] = [
  { href: "/workspace", icon: "home", label: "Home" },
  { href: "/workspace/programmes", icon: "folder", label: "Programmes" },
  { href: "/workspace/coursefiles", icon: "content_copy", label: "Coursefiles" },
  { href: "/workspace/documents", icon: "description", label: "Documents" },
  { href: "/workspace/agents/jarvis", icon: "auto_awesome", label: "JARVIS" },
];

// Mobile nav bar only shows 5 items (no Programmes, replace with Settings)
const MOBILE_NAV_ITEMS: Omit<NavItem, "active">[] = [
  { href: "/workspace", icon: "home", label: "Home" },
  { href: "/workspace/coursefiles", icon: "content_copy", label: "Coursefiles" },
  { href: "/workspace/documents", icon: "description", label: "Documents" },
  { href: "/workspace/agents/jarvis", icon: "auto_awesome", label: "JARVIS" },
  { href: "/workspace/settings", icon: "settings", label: "Settings" },
];

type NavMode = "drawer" | "rail" | "bar";

function getNavMode(width: number): NavMode {
  if (width >= 1200) return "drawer";
  if (width >= 600) return "rail";
  return "bar";
}

interface AppShellProps {
  children: React.ReactNode;
  user?: NavUser;
  recent?: RecentCoursefile[];
}

export function AppShell({ children, user, recent }: AppShellProps) {
  const pathname = usePathname();
  const [navMode, setNavMode] = useState<NavMode | null>(null);

  useEffect(() => {
    function handleResize() {
      setNavMode(getNavMode(window.innerWidth));
    }

    // Set initial value
    handleResize();

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const isJarvisPage = pathname.startsWith("/workspace/agents/");

  function withActive<T extends Omit<NavItem, "active">>(items: T[]): NavItem[] {
    return items.map((item) => ({
      ...item,
      active:
        item.href === "/workspace"
          ? pathname === "/workspace" || pathname === "/workspace/"
          : pathname.startsWith(item.href),
    }));
  }

  if (!navMode) {
    return (
      <div className="flex h-full">
        <main className="min-w-0 flex-1 overflow-auto">{children}</main>
      </div>
    );
  }

  if (navMode === "drawer") {
    return (
      <div className="flex h-full flex-row">
        <NavDrawer items={withActive(NAV_ITEMS)} recent={recent} user={user} />
        <main className="min-w-0 flex-1 overflow-auto">{children}</main>
        {!isJarvisPage && <JarvisFab />}
      </div>
    );
  }

  if (navMode === "rail") {
    return (
      <div className="flex h-full flex-row">
        <NavRail items={withActive(NAV_ITEMS)} />
        <main className="min-w-0 flex-1 overflow-auto">{children}</main>
        {!isJarvisPage && <JarvisFab />}
      </div>
    );
  }

  // Mobile: bar mode
  return (
    <div className="flex h-full flex-col">
      <main className="min-w-0 flex-1 overflow-auto pb-24">{children}</main>
      <NavBar items={withActive(MOBILE_NAV_ITEMS)} />
      {/* Floating FAB above bottom nav on mobile — left side to avoid JARVIS FAB on right */}
      <Link
        href="/workspace/coursefiles/new"
        className={cn(
          "fixed bottom-[5.5rem] left-4 z-40",
          "flex h-14 w-14 items-center justify-center rounded-full shadow-lg",
          "transition-[background-color,box-shadow] duration-150",
          "focus-visible:outline-3 focus-visible:outline-offset-2",
        )}
        style={{
          background: "var(--md-sys-color-primary-container)",
          color: "var(--md-sys-color-on-primary-container)",
        }}
        aria-label="New Coursefile"
      >
        <Icon name="edit" size={24} />
      </Link>
      {!isJarvisPage && <JarvisFab />}
    </div>
  );
}
