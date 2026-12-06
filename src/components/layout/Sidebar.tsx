"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Calendar,
  CheckSquare,
  Compass,
  FolderKanban,
  LayoutDashboard,
  Loader2,
  LogOut,
  Repeat,
  Settings,
  Target,
  type LucideIcon,
} from "lucide-react";

import { LOGIN_PATH } from "@/lib/auth/routes";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { mapAuthError } from "@/lib/validation/auth";

type NavItem = {
  readonly label: string;
  readonly href: string;
  readonly icon: LucideIcon;
};

type NavGroup = {
  readonly id: string;
  readonly label: string;
  readonly items: readonly NavItem[];
};

const PRIMARY_NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "sidebar-nav-group-daily",
    label: "Daily",
    items: [
      { label: "Dashboard", href: "/", icon: LayoutDashboard },
      { label: "Calendar", href: "/calendar", icon: Calendar },
      { label: "Tasks", href: "/tasks", icon: CheckSquare },
      { label: "Habits", href: "/habits", icon: Repeat },
    ],
  },
  {
    id: "sidebar-nav-group-plan",
    label: "Plan",
    items: [
      { label: "Goals", href: "/goals", icon: Target },
      { label: "Projects", href: "/projects", icon: FolderKanban },
    ],
  },
];

const SETTINGS_NAV_ITEM: NavItem = {
  label: "Settings",
  href: "/settings",
  icon: Settings,
};

function isActiveRoute(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({
  userEmail,
}: {
  readonly userEmail: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  async function handleSignOut() {
    setSignOutError(null);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSignOutError(mapAuthError(null, "signout", false).message);
      return;
    }

    setIsSigningOut(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signOut();
      if (error) {
        setSignOutError(mapAuthError(error, "signout", navigator.onLine).message);
        setIsSigningOut(false);
        return;
      }
      router.replace(LOGIN_PATH);
      router.refresh();
    } catch (error) {
      const online = typeof navigator === "undefined" ? true : navigator.onLine;
      setSignOutError(mapAuthError(error, "signout", online).message);
      setIsSigningOut(false);
    }
  }

  function renderNavLink(item: NavItem) {
    const active = isActiveRoute(pathname, item.href);
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "group relative flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            active
              ? "bg-accent font-medium text-accent-foreground"
              : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
          )}
        >
          {active ? (
            <span
              aria-hidden="true"
              className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary"
            />
          ) : null}
          <Icon
            className={cn(
              "h-4 w-4 shrink-0",
              active
                ? "text-foreground"
                : "text-muted-foreground group-hover:text-foreground",
            )}
            aria-hidden="true"
          />
          <span>{item.label}</span>
        </Link>
      </li>
    );
  }

  return (
    <aside
      aria-label="Workspace navigation"
      className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-border bg-sidebar text-sidebar-foreground"
    >
      <div className="flex h-16 items-center gap-2.5 border-b border-border px-5">
        <span className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card text-foreground">
          <Compass className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="text-sm font-semibold tracking-tight text-foreground">
          ProductivityHub
        </span>
      </div>

      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-5">
        <div className="space-y-5">
          {PRIMARY_NAV_GROUPS.map((group) => (
            <div key={group.id} role="group" aria-labelledby={group.id}>
              <p
                id={group.id}
                className="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
              >
                {group.label}
              </p>
              <ul className="space-y-1">{group.items.map(renderNavLink)}</ul>
            </div>
          ))}
        </div>

        <div className="my-5 border-t border-border" />

        <ul className="space-y-1">{renderNavLink(SETTINGS_NAV_ITEM)}</ul>
      </nav>

      <div className="border-t border-border px-4 py-4">
        {userEmail ? (
          <p
            className="mb-3 truncate px-1 text-xs text-muted-foreground"
            title={userEmail}
          >
            {userEmail}
          </p>
        ) : null}

        {signOutError ? (
          <p
            role="alert"
            className="mb-2.5 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-xs text-foreground"
          >
            {signOutError}
          </p>
        ) : null}

        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={isSigningOut}
          className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSigningOut ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Signing out…</span>
            </>
          ) : (
            <>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
