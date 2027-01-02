"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, LogOut, Menu, Moon, Search, Smartphone, Sun } from "lucide-react";
import { signOut } from "@/actions/auth";
import { BrandMark } from "@/components/layout/BrandMark";
import type { OpenSessionIndicator } from "@/components/layout/DesktopSidebar";
import { OPEN_COMMAND_PALETTE_EVENT } from "@/components/layout/command-events";
import { currentNavItem, NAV_ITEMS } from "@/components/layout/nav-items";
import { useTheme } from "@/components/layout/ThemeProvider";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { routeTone } from "@/lib/presentation";
import { bindOfflineWorkoutAccount } from "@/lib/offline-workout";

const SECTION_HEADINGS: Record<string, string> = {
  "/workout": "Workouts",
  "/mobility": "Daily log",
  "/settings": "Account",
};

export function MobileHeader({
  openSession = null,
  missedSetsThisWeek = 0,
}: {
  openSession?: OpenSessionIndicator;
  missedSetsThisWeek?: number;
}) {
  const pathname = usePathname();
  const { resolvedTheme, toggleTheme } = useTheme();
  const activeItem = currentNavItem(pathname);

  const showInlineResume = Boolean(openSession && pathname !== "/workout");

  return (
    <header
      className="app-mobile-top sticky top-0 z-30 border-b border-white/15 bg-raised md:hidden"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className="flex min-w-0 h-14 items-center justify-between gap-2 px-4">
        <Link
          href="/"
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span className="app-symbol" aria-hidden="true">
            <BrandMark className="size-6" />
          </span>
          <span className="truncate font-display text-lg font-semibold tracking-tight text-primary">
            Athanor
          </span>
        </Link>

        <div className="flex min-w-0 shrink-0 items-center gap-1.5">
          {showInlineResume && openSession ? (
            <Link
              href="/workout"
              data-tone="training"
              aria-label={`Resume open workout (${openSession.savedSets} sets saved)`}
              className="resume-shortcut inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-white/25 bg-white/15 px-3 text-caption font-semibold text-primary transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span className="size-2 rounded-full bg-emerald-300" aria-hidden />
              <span>Resume</span>
              <span className="num text-[11px] opacity-85">{openSession.savedSets}</span>
            </Link>
          ) : null}

          <button
            type="button"
            aria-label="Quick jump search"
            onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
            className="flex size-11 items-center justify-center rounded-control text-secondary transition-colors hover:bg-white/10 hover:text-primary"
          >
            <Search className="size-5" strokeWidth={1.85} />
          </button>

          <Sheet>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Open navigation"
                className="flex size-11 items-center justify-center rounded-control text-primary transition-colors hover:bg-white/10"
              >
                <Menu className="size-5" strokeWidth={1.9} />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[min(22rem,88vw)] gap-0 border-l border-rule bg-raised p-0">
              <SheetHeader className="border-b border-rule px-4 py-4 pr-14 text-left">
                <SheetTitle className="font-display text-2xl font-semibold text-primary">
                  Athanor
                </SheetTitle>
                <SheetDescription className="text-caption text-tertiary">
                  Training ledger navigation
                </SheetDescription>
              </SheetHeader>

              {openSession ? (
                <div
                  className="resume-shortcut border-b border-rule bg-accent-subtle/40 p-3"
                  data-tone="training"
                >
                  <SheetClose asChild>
                    <Link
                      href="/workout"
                      className="block rounded-panel border border-accent-line bg-raised p-3 transition-colors hover:bg-sunken/60"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-accent">
                        <span className="flex items-center gap-1.5">
                          <span className="size-2 rounded-full bg-accent" aria-hidden />
                          Live session
                        </span>
                        <span className="num rounded-pill border border-accent-line bg-accent-subtle px-2 py-0.5 text-accent">
                          {openSession.savedSets} {openSession.savedSets === 1 ? "set" : "sets"}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate text-row font-semibold text-primary">
                        {openSession.sessionName.split(" — ")[0]}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 text-caption font-medium text-accent">
                        Resume workout <ArrowRight className="size-3.5" aria-hidden />
                      </p>
                    </Link>
                  </SheetClose>
                </div>
              ) : null}

              {missedSetsThisWeek > 0 ? (
                <div className="border-b border-rule px-3 py-2.5">
                  <SheetClose asChild>
                    <Link
                      href="/workout#missed-this-week"
                      className="missed-shortcut flex min-h-11 items-center justify-between gap-2 rounded-control border px-3 py-2 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="missed-dot size-2 shrink-0 rounded-full" aria-hidden />
                        <span className="num truncate">
                          Missed this week ({missedSetsThisWeek})
                        </span>
                      </span>
                      <ArrowRight className="size-3.5 shrink-0" aria-hidden />
                    </Link>
                  </SheetClose>
                </div>
              ) : null}

              <nav aria-label="Primary" className="navigation-index flex-1 overflow-y-auto p-3">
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
                        <SheetClose asChild>
                          <Link
                            href={item.href}
                            data-tone={routeTone(item.href)}
                            aria-current={isActive ? "page" : undefined}
                            className={cn(
                              "flex min-h-11 items-center gap-3 rounded-control px-3 text-row font-medium transition-colors",
                              isActive
                                ? "bg-ink font-semibold text-ink-text"
                                : "text-secondary hover:bg-sunken hover:text-primary"
                            )}
                          >
                            <item.icon
                              size={18}
                              strokeWidth={isActive ? 2.1 : 1.75}
                              className="shrink-0"
                              aria-hidden
                            />
                            <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          </Link>
                        </SheetClose>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-4 border-t border-rule pt-3">
                  <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-tertiary">
                    Companion
                  </p>
                  <SheetClose asChild>
                    <Link
                      href="/android"
                      className="flex min-h-11 items-center gap-3 rounded-control px-3 text-row font-medium text-secondary transition-colors hover:bg-sunken hover:text-primary"
                    >
                      <Smartphone className="size-4 shrink-0 text-tertiary" aria-hidden />
                      <span>Android APK &amp; sync</span>
                    </Link>
                  </SheetClose>
                </div>
              </nav>

              <div className="border-t border-rule p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={
                    resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"
                  }
                  className="mb-1 flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-row font-medium text-secondary transition-colors hover:bg-sunken hover:text-primary"
                >
                  {resolvedTheme === "dark" ? (
                    <Sun className="size-4 text-accent" aria-hidden />
                  ) : (
                    <Moon className="size-4 text-tertiary" aria-hidden />
                  )}
                  <span>{resolvedTheme === "dark" ? "Light mode" : "Dark mode"}</span>
                </button>
                <form action={signOut} onSubmit={() => bindOfflineWorkoutAccount(null)}>
                  <button
                    type="submit"
                    className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-row font-medium text-secondary transition-colors hover:bg-sunken hover:text-primary"
                  >
                    <LogOut className="size-4" aria-hidden />
                    <span>Sign out</span>
                  </button>
                </form>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
