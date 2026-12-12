import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { ScoreRing } from "@/components/m3/score-ring";
import { Logo } from "@/components/app/logo";
import { NavThemeToggle } from "@/components/app/theme";
import { cn } from "@/lib/utils";
import { signOut } from "@/lib/actions/auth";

export interface NavItem {
  href: string;
  icon: string;
  label: string;
  active?: boolean;
}

export interface RecentCoursefile {
  id: string;
  title: string;
  score: number;
  href: string;
}

export interface NavUser {
  name: string;
  email: string;
  initials: string;
}

interface NavDrawerProps {
  items: NavItem[];
  recent?: RecentCoursefile[];
  user?: NavUser;
}

export function NavDrawer({ items, recent, user }: NavDrawerProps) {
  return (
    <nav
      className="flex h-full w-[280px] shrink-0 flex-col"
      style={{ background: "var(--md-sys-color-surface-container-low, var(--md-sys-color-surface-variant))" }}
      aria-label="Main navigation"
    >
      {/* Logo */}
      <div className="px-6 pt-6 pb-4">
        <Logo href="/workspace" />
      </div>

      {/* Extended FAB — New Coursefile */}
      <div className="px-4 pb-4">
        <Link
          href="/workspace/upload"
          className={cn(
            "inline-flex h-12 w-full items-center gap-3 rounded-full px-5 shadow-md",
            "text-[14px] leading-[20px] tracking-[0.1px] font-medium whitespace-nowrap",
            "transition-[background-color,box-shadow] duration-150",
            "focus-visible:outline-3 focus-visible:outline-offset-2",
          )}
          style={{
            background: "var(--md-sys-color-primary-container)",
            color: "var(--md-sys-color-on-primary-container)",
          }}
        >
          <Icon name="edit" size={24} />
          New Coursefile
        </Link>
      </div>

      {/* Nav items */}
      <div className="flex flex-col gap-1 px-3 overflow-y-auto">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className={cn(
              "flex h-11 items-center gap-3 rounded-full px-4",
              "text-[14px] leading-[20px] tracking-[0.1px] font-medium",
              "transition-colors duration-150",
              "focus-visible:outline-3 focus-visible:outline-offset-2",
              item.active
                ? "text-[var(--md-sys-color-on-secondary-container)]"
                : "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]",
            )}
            style={
              item.active
                ? { background: "var(--md-sys-color-secondary-container)" }
                : undefined
            }
          >
            <Icon name={item.icon} size={24} fill={item.active} />
            {item.label}
          </Link>
        ))}
      </div>

      {/* Recent coursefiles */}
      {recent && recent.length > 0 && (
        <>
          <div
            className="mx-4 my-3 h-px"
            style={{ background: "var(--md-sys-color-outline-variant)" }}
          />
          <div className="px-4">
            <p
              className="mb-2 px-2 text-[11px] font-medium uppercase tracking-[0.5px]"
              style={{ color: "var(--md-sys-color-on-surface-variant)" }}
            >
              Recent coursefiles
            </p>
            <div className="flex flex-col gap-1">
              {recent.map((cf) => (
                <Link
                  key={cf.id}
                  href={cf.href}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-[20px] px-3",
                    "text-[13px] leading-5 truncate",
                    "transition-colors duration-150",
                    "hover:bg-[var(--md-sys-color-surface-variant)]",
                    "focus-visible:outline-3 focus-visible:outline-offset-2",
                  )}
                  style={{ color: "var(--md-sys-color-on-surface)" }}
                >
                  <ScoreRing score={cf.score} size={28} />
                  <span className="truncate">{cf.title}</span>
                </Link>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Spacer */}
      <div className="flex-1" />

      {/* Divider + Settings + User */}
      <div
        className="mx-4 h-px"
        style={{ background: "var(--md-sys-color-outline-variant)" }}
      />
      <div className="p-3 grid gap-1">
        <Link
          href="/workspace/admin"
          className={cn(
            "flex h-11 items-center gap-3 rounded-full px-4",
            "text-[14px] leading-[20px] tracking-[0.1px] font-medium",
            "transition-colors duration-150",
            "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]",
            "focus-visible:outline-3 focus-visible:outline-offset-2",
          )}
        >
          <Icon name="admin_panel_settings" size={24} />
          Admin
        </Link>
        <Link
          href="/workspace/settings"
          className={cn(
            "flex h-11 items-center gap-3 rounded-full px-4",
            "text-[14px] leading-[20px] tracking-[0.1px] font-medium",
            "transition-colors duration-150",
            "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]",
            "focus-visible:outline-3 focus-visible:outline-offset-2",
          )}
        >
          <Icon name="settings" size={24} />
          Settings
        </Link>
        <NavThemeToggle />
        {user && (
          <div className="flex items-center gap-2 rounded-full px-4 py-2">
            <div
              className="size-8 shrink-0 rounded-full flex items-center justify-center text-[12px] font-medium"
              style={{
                background: "var(--md-sys-color-primary-container)",
                color: "var(--md-sys-color-on-primary-container)",
              }}
            >
              {user.initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-[18px] font-medium text-[var(--md-sys-color-on-surface)] truncate">
                {user.name}
              </p>
              <p className="text-[11px] leading-[14px] text-[var(--md-sys-color-on-surface-variant)] truncate">
                {user.email}
              </p>
            </div>
          </div>
        )}
        <form action={signOut}>
          <button
            type="submit"
            className={cn(
              "flex h-11 w-full items-center gap-3 rounded-full px-4",
              "text-[14px] leading-[20px] tracking-[0.1px] font-medium",
              "transition-colors duration-150 cursor-pointer",
              "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]",
              "hover:bg-[var(--md-sys-color-surface-variant)]",
              "focus-visible:outline-3 focus-visible:outline-offset-2",
            )}
          >
            <Icon name="logout" size={24} />
            Sign out
          </button>
        </form>
      </div>
    </nav>
  );
}
