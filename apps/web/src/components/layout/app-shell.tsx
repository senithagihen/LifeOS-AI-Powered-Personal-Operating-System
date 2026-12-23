"use client";

import { UserButton } from "@clerk/nextjs";
import {
  BarChart3,
  Bell,
  CalendarDays,
  CheckCheck,
  CheckSquare,
  Command,
  FileText,
  Flame,
  FolderKanban,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Target,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from "@/hooks/use-notifications";
import { useUserProfile } from "@/hooks/use-user-profile";
import { cn } from "@/lib/cn";
import { QuickCaptureDialog } from "./quick-capture-dialog";
import { ThemeToggle } from "./theme-toggle";

const PRIMARY_NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/habits", label: "Habits", icon: Flame },
  { href: "/notes", label: "Notes", icon: FileText },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [captureOpen, setCaptureOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);

  const profileQuery = useUserProfile();
  const notificationsQuery = useNotifications({ limit: 10 });
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  React.useEffect(() => {
    if (profileQuery.data && !profileQuery.data.onboardingCompleted && pathname !== "/onboarding") {
      router.replace("/onboarding");
    }
  }, [profileQuery.data, pathname, router]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCaptureOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-line px-4">
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-ink">
          <span className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-brand text-xs font-bold text-white">
            L
          </span>
          {!collapsed ? <span className="tracking-tight">LifeOS</span> : null}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden rounded-[6px] p-1.5 text-ink-muted hover:bg-elevated hover:text-ink lg:inline-flex"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={() => setCaptureOpen(true)}
          className={cn(
            "flex w-full items-center gap-2 rounded-[8px] border border-line bg-elevated px-3 py-2 text-xs text-ink-secondary transition-colors hover:border-line-strong hover:text-ink",
            collapsed && "justify-center px-2",
          )}
        >
          <Command className="h-3.5 w-3.5 shrink-0" />
          {!collapsed ? (
            <>
              <span className="flex-1 text-left">Quick capture</span>
              <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px]">
                ⌘K
              </kbd>
            </>
          ) : null}
        </button>
      </div>

      <nav className="flex-1 space-y-1 px-2.5" aria-label="Main navigation">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-[8px] px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-brand-subtle text-brand"
                  : "text-ink-secondary hover:bg-elevated hover:text-ink",
                collapsed && "justify-center px-2",
              )}
              title={collapsed ? item.label : undefined}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed ? <span>{item.label}</span> : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-line p-2.5 space-y-1">
        <Link
          href="/settings"
          onClick={() => setMobileOpen(false)}
          className={cn(
            "flex items-center gap-3 rounded-[8px] px-3 py-2 text-sm font-medium transition-colors",
            pathname.startsWith("/settings")
              ? "bg-brand-subtle text-brand"
              : "text-ink-secondary hover:bg-elevated hover:text-ink",
            collapsed && "justify-center px-2",
          )}
        >
          <Settings className="h-4 w-4 shrink-0" />
          {!collapsed ? <span>Settings</span> : null}
        </Link>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Desktop Left Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-line bg-surface transition-all duration-150 lg:block",
          collapsed ? "w-16" : "w-60",
        )}
      >
        {navContent}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 border-r border-line bg-surface">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 rounded p-1 text-ink-muted hover:bg-elevated"
            >
              <X className="h-4 w-4" />
            </button>
            {navContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-[6px] p-1.5 text-ink-secondary hover:bg-elevated lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs font-medium text-ink-secondary">
              {profileQuery.data?.timezone ? (
                <span className="font-mono">{profileQuery.data.timezone}</span>
              ) : (
                "Personal Operating System"
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle compact />

            {/* Notification Tray */}
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Notifications"
                onClick={() => setNotifOpen((prev) => !prev)}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white">
                    {unreadCount}
                  </span>
                ) : null}
              </Button>

              {notifOpen ? (
                <div
                  role="dialog"
                  aria-label="Notifications tray"
                  className="absolute right-0 mt-2 w-80 rounded-[12px] border border-line bg-surface p-3 shadow-xl"
                >
                  <div className="mb-2 flex items-center justify-between border-b border-line pb-2">
                    <span className="text-xs font-semibold text-ink">Notifications</span>
                    <button
                      type="button"
                      onClick={() => void markAllRead.mutateAsync()}
                      disabled={markAllRead.isPending || unreadCount === 0}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-brand disabled:opacity-40"
                    >
                      <CheckCheck className="h-3 w-3" />
                      Mark all read
                    </button>
                  </div>

                  {notificationsQuery.isLoading ? (
                    <p className="py-4 text-center text-xs text-ink-muted">Loading...</p>
                  ) : notificationsQuery.isError ? (
                    <p className="py-3 text-xs text-danger">{notificationsQuery.error.message}</p>
                  ) : (notificationsQuery.data?.items.length ?? 0) === 0 ? (
                    <p className="py-5 text-center text-xs text-ink-muted">
                      You are all caught up.
                    </p>
                  ) : (
                    <ul className="max-h-72 space-y-1.5 overflow-y-auto">
                      {notificationsQuery.data?.items.map((item) => (
                        <li
                          key={item.id}
                          className={cn(
                            "rounded-[8px] border p-2.5 text-xs",
                            item.isRead
                              ? "border-line bg-surface text-ink-secondary"
                              : "border-brand/30 bg-brand-subtle/40 text-ink",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-medium">{item.title}</p>
                            {!item.isRead ? (
                              <button
                                type="button"
                                onClick={() => void markRead.mutateAsync(item.id)}
                                className="text-[10px] font-medium text-brand hover:underline"
                              >
                                Read
                              </button>
                            ) : (
                              <Badge variant="neutral">Read</Badge>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-ink-secondary">{item.body}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            {clerkConfigured ? <UserButton /> : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>

      <QuickCaptureDialog open={captureOpen} onOpenChange={setCaptureOpen} />
    </div>
  );
}
