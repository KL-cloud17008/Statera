"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ListChecks, Footprints, History, LayoutDashboard, PersonStanding } from "lucide-react";
import type { OpenSessionIndicator } from "@/components/layout/DesktopSidebar";
import { routeTone } from "@/lib/presentation";
import { cn } from "@/lib/utils";

const BOTTOM_TABS = [
  { label: "Home", href: "/", icon: LayoutDashboard, match: (p: string) => p === "/" || p === "/dashboard" },
  {
    label: "Workout",
    href: "/workout",
    icon: ListChecks,
    match: (p: string) =>
      p === "/workout" ||
      p.startsWith("/workout/plan") ||
      p.startsWith("/workout/suggestions") ||
      p.startsWith("/workout/exercise"),
  },
  { label: "Steps", href: "/steps", icon: Footprints, match: (p: string) => p.startsWith("/steps") },
  {
    label: "Mobility",
    href: "/mobility",
    icon: PersonStanding,
    match: (p: string) => p.startsWith("/mobility") || p.startsWith("/flexibility-balance"),
  },
  {
    label: "History",
    href: "/workout/history",
    icon: History,
    match: (p: string) =>
      p.startsWith("/workout/history") ||
      p.startsWith("/workout/analytics") ||
      p.startsWith("/workout/journal"),
  },
] as const;

export function MobileBottomNav({ openSession = null }: { openSession?: OpenSessionIndicator }) {
  const pathname = usePathname();

  // Yield cleanly whenever the active workout's sticky mobile session action bar is mounted.
  const yieldToSessionBar = Boolean(
    openSession && (pathname === "/workout" || pathname === "/offline-workout")
  );
  if (yieldToSessionBar) return null;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="app-tabs fixed inset-x-0 bottom-0 z-30 border-t border-rule-strong/75 bg-raised/95 backdrop-blur-md supports-[backdrop-filter]:bg-raised/90 md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="grid min-h-[3.85rem] grid-cols-5 items-stretch">
        {BOTTOM_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.match(pathname);
          const isWorkoutWithLiveSession = tab.href === "/workout" && Boolean(openSession);
          return (
            <li key={tab.href} className="min-w-0">
              <Link
                href={tab.href}
                data-tone={routeTone(tab.href)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex h-full min-h-12 flex-col items-center justify-center gap-1 rounded-control px-1 text-[11px] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none",
                  isActive ? "font-semibold text-accent" : "font-medium text-tertiary hover:text-primary"
                )}
              >
                <span className="app-tab-icon relative inline-flex items-center justify-center">
                  <Icon className="size-5 shrink-0" strokeWidth={isActive ? 2.2 : 1.75} aria-hidden />
                  {isWorkoutWithLiveSession ? (
                    <span
                      aria-label="Active workout session in progress"
                      className="resume-shortcut absolute right-0 top-0 flex size-2"
                    >
                      <span
                        className={cn(
                          "relative inline-flex size-2 rounded-full bg-emerald-500 ring-2",
                          isActive ? "ring-ink" : "ring-raised"
                        )}
                      />
                    </span>
                  ) : null}
                </span>
                <span className="max-w-full truncate leading-none">{isWorkoutWithLiveSession ? "Resume" : tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
