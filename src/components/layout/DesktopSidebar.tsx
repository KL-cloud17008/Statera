"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, LogOut, Moon, Search, Sun } from "lucide-react";
import { signOut } from "@/actions/auth";
import { BrandMark } from "@/components/layout/BrandMark";
import { currentNavItem, NAV_ITEMS } from "@/components/layout/nav-items";
import { OPEN_COMMAND_PALETTE_EVENT } from "@/components/layout/command-events";
import { useTheme } from "@/components/layout/ThemeProvider";
import { cn } from "@/lib/utils";
import { routeTone } from "@/lib/presentation";
import { bindOfflineWorkoutAccount } from "@/lib/offline-workout";

export type OpenSessionIndicator = {
  id: string;
  sessionName: string;
  savedSets: number;
} | null;

const SECTION_HEADINGS: Record<string, string> = {
  "/workout": "Workouts",
  "/mobility": "Daily log",
  "/settings": "Account",
};

export function DesktopSidebar({
  openSession = null,
  missedSetsThisWeek = 0,
}: {
  openSession?: OpenSessionIndicator;
  missedSetsThisWeek?: number;
}) {
  const pathname = usePathname();
  const activeItem = currentNavItem(pathname);
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <aside className="app-rail fixed inset-y-0 left-0 z-40 hidden w-rail flex-col border-r border-rule bg-raised md:flex">
      <Link
        href="/"
        className="flex h-[4.5rem] shrink-0 items-center gap-3 border-b border-rule px-5 text-primary transition-colors hover:bg-row-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        aria-label="Athanor — dashboard"
      >
        <span className="app-symbol">
          <BrandMark className="size-7" />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-display text-xl font-semibold leading-none tracking-tight">
            Athanor
          </span>
          <span className="mt-1 block truncate text-caption text-tertiary">Training ledger</span>
        </span>
      </Link>

      <div className="px-3 pb-2.5">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-control border border-rule bg-sunken/80 px-3 py-1.5 text-caption text-secondary transition-colors hover:border-rule-strong hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          aria-label="Open quick jump command palette"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Search className="size-3.5 shrink-0 text-tertiary" aria-hidden />
            <span className="truncate">Quick jump…</span>
          </span>
          <kbd className="shrink-0 rounded-control border border-rule bg-raised px-1.5 py-0.5 font-mono text-[11px] font-medium text-tertiary">
            Ctrl K
          </kbd>
        </button>
      </div>

      <nav aria-label="Primary" className="navigation-index flex-1 overflow-y-auto py-1">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item, index) => {
            const isActive = item === activeItem;
            const heading = SECTION_HEADINGS[item.href];
            return (
              <li key={item.href}>
                {heading ? (
                  <p
                    className={cn(
                      "px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-tertiary",
                      index > 0 && "pt-3"
                    )}
                  >
                    {heading}
                  </p>
                ) : null}
                <Link
                  href={item.href}
                  data-tone={routeTone(item.href)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group relative flex min-h-11 items-center gap-3 rounded-control px-3 text-row font-medium",
                    "transition-colors duration-(--duration-fast) ease-(--ease-out) motion-reduce:transition-none",
                    isActive
                      ? "bg-ink font-semibold text-ink-text"
                      : "text-secondary hover:bg-sunken hover:text-primary"
                  )}
                >
                  {isActive ? (
                    <span
                      aria-hidden
                      className="absolute inset-y-2 left-1 w-0.5 rounded-pill bg-ink-text/80"
                    />
                  ) : null}
                  <item.icon
                    size={18}
                    strokeWidth={isActive ? 2.1 : 1.75}
                    className="shrink-0"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate leading-snug">{item.label}</span>
                  {isActive ? (
                    <span
                      aria-hidden
                      className="size-1.5 shrink-0 rounded-full bg-ink-text/75"
                    />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {missedSetsThisWeek > 0 ? (
        <div className="shrink-0 border-t border-rule px-3 py-2.5">
          <Link
            href="/workout#missed-this-week"
            className="missed-shortcut flex min-h-11 items-center justify-between gap-2 rounded-control border px-3 py-1.5 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="missed-dot size-2 shrink-0 rounded-full" aria-hidden />
              <span className="num truncate">Missed ({missedSetsThisWeek})</span>
            </span>
            <ArrowRight className="size-3.5 shrink-0" aria-hidden />
          </Link>
        </div>
      ) : null}

      {openSession && pathname !== "/workout" ? (
        <div className="resume-shortcut shrink-0 border-t border-rule p-3" data-tone="training">
          <Link
            href="/workout"
            className="block rounded-panel border border-accent-line bg-accent-subtle/80 p-3 transition-colors hover:bg-accent-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-accent">
                <span className="size-2 rounded-full bg-accent" aria-hidden />
                Live session
              </span>
              <span className="num rounded-pill border border-accent-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-accent">
                {openSession.savedSets} {openSession.savedSets === 1 ? "set" : "sets"}
              </span>
            </div>
            <p className="mt-1.5 truncate text-caption font-semibold text-primary">
              {openSession.sessionName.split(" — ")[0]}
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-accent">
              Resume workout <ArrowRight className="size-3" aria-hidden />
            </p>
          </Link>
        </div>
      ) : null}

      <div className="shrink-0 border-t border-rule p-2">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-control px-3 text-row font-medium text-secondary transition-colors duration-(--duration-fast) ease-(--ease-out) hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
        >
          <span className="flex items-center gap-3">
            {resolvedTheme === "dark" ? (
              <Sun className="size-4 shrink-0 text-accent" strokeWidth={1.8} aria-hidden />
            ) : (
              <Moon className="size-4 shrink-0 text-tertiary" strokeWidth={1.8} aria-hidden />
            )}
            <span>{resolvedTheme === "dark" ? "Light mode" : "Dark mode"}</span>
          </span>
        </button>

        <form action={signOut} onSubmit={() => bindOfflineWorkoutAccount(null)} className="mt-0.5">
          <button
            type="submit"
            className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-row font-medium text-tertiary transition-colors duration-(--duration-fast) ease-(--ease-out) hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
          >
            <LogOut className="size-4 shrink-0" strokeWidth={1.8} aria-hidden />
            <span>Sign out</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
