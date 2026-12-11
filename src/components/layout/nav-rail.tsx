import Link from "next/link";
import { Icon } from "@/components/m3/icon";
import { cn } from "@/lib/utils";
import { signOut } from "@/lib/actions/auth";
import type { NavItem } from "./nav-drawer";

export type { NavItem };

interface NavRailProps {
  items: NavItem[];
}

export function NavRail({ items }: NavRailProps) {
  return (
    <nav
      className="flex h-full w-20 shrink-0 flex-col items-center"
      style={{ background: "var(--md-sys-color-surface-container-low, var(--md-sys-color-surface-variant))" }}
      aria-label="Main navigation"
    >
      {/* FAB icon-only */}
      <div className="mt-4 mb-2">
        <Link
          href="/workspace/coursefiles/new"
          className={cn(
            "flex h-14 w-14 items-center justify-center rounded-full shadow-md",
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
      </div>

      {/* Nav items */}
      <div className="flex flex-1 flex-col items-center gap-1 pt-2 w-full">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className={cn(
              "flex flex-col items-center gap-1 w-full py-2 px-2",
              "transition-colors duration-150",
              "focus-visible:outline-3 focus-visible:outline-offset-2",
              item.active
                ? "text-[var(--md-sys-color-on-secondary-container)]"
                : "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]",
            )}
          >
            {/* Pill indicator */}
            <div
              className={cn(
                "flex h-8 w-16 items-center justify-center rounded-full",
                "transition-colors duration-150",
                item.active
                  ? "bg-[var(--md-sys-color-secondary-container)]"
                  : "hover:bg-[var(--md-sys-color-surface-variant)]",
              )}
            >
              <Icon name={item.icon} size={24} fill={item.active} />
            </div>
            <span className="text-[12px] leading-4 font-medium text-center">{item.label}</span>
          </Link>
        ))}
      </div>

      {/* Settings + Sign out at bottom */}
      <div className="mb-3 flex flex-col items-center w-full px-2 gap-1">
        <Link
          href="/workspace/settings"
          className={cn(
            "flex flex-col items-center gap-1 w-full py-2",
            "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]",
            "transition-colors duration-150",
            "focus-visible:outline-3 focus-visible:outline-offset-2",
          )}
        >
          <div className="flex h-8 w-16 items-center justify-center rounded-full hover:bg-[var(--md-sys-color-surface-variant)]">
            <Icon name="settings" size={24} />
          </div>
          <span className="text-[12px] leading-4 font-medium">Settings</span>
        </Link>
        <form action={signOut} className="w-full">
          <button
            type="submit"
            className={cn(
              "flex flex-col items-center gap-1 w-full py-2 cursor-pointer",
              "text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]",
              "transition-colors duration-150",
              "focus-visible:outline-3 focus-visible:outline-offset-2",
            )}
          >
            <div className="flex h-8 w-16 items-center justify-center rounded-full hover:bg-[var(--md-sys-color-surface-variant)]">
              <Icon name="logout" size={24} />
            </div>
            <span className="text-[12px] leading-4 font-medium">Sign out</span>
          </button>
        </form>
      </div>
    </nav>
  );
}
