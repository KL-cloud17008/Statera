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
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { routeTone } from "@/lib/presentation";
import { bindOfflineWorkoutAccount } from "@/lib/offline-workout";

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
      className="app-mobile-top sticky top-0 z-30 border-b border-rule bg-raised md:hidden"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className="flex h-14 items-center justify-between gap-2 px-4">
        <Link href="/" className="flex min-h-touch min-w-0 flex-1 items-center gap-2">
          <span className="app-symbol" aria-hidden="true">
            <BrandMark className="size-6" />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight text-primary">Athanor</span>
        </Link>

        <div className="flex shrink-0 items-center gap-1">
          {showInlineResume && openSession ? (
            <Link
              href="/workout"
              data-tone="training"
              aria-label={`Resume open workout (${openSession.savedSets} sets saved)`}
              className="resume-shortcut inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-caption font-semibold text-accent transition-colors hover:bg-accent-subtle/80 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="size-1.5 rounded-pill bg-accent" aria-hidden />
              <span>Resume</span>
            </Link>
          ) : null}

          <button
            type="button"
            aria-label="Quick jump search"
            onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
            className="flex size-touch items-center justify-center rounded-control border border-rule bg-raised text-secondary hover:bg-sunken hover:text-primary"
          >
            <Search className="size-5" strokeWidth={1.8} />
          </button>

          <Sheet>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Open navigation"
                className="flex size-touch items-center justify-center rounded-control border border-control-border bg-raised text-primary hover:bg-sunken"
              >
                <Menu className="size-5" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[min(22rem,88vw)] gap-0 p-0">
              <SheetHeader className="border-b border-rule p-4 pr-14 text-left">
                <SheetTitle className="font-display text-2xl font-semibold">Athanor</SheetTitle>
                <SheetDescription>Navigation</SheetDescription>
              </SheetHeader>

              {openSession ? (
                <div className="resume-shortcut border-b border-rule bg-accent-subtle/40 p-3" data-tone="training">
                  <SheetClose asChild>
                    <Link
                      href="/workout"
                      className="block rounded-control border border-accent/35 bg-raised p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-accent">
                        <span className="flex items-center gap-1.5">
                          <span className="size-2 rounded-pill bg-accent" aria-hidden />
                          Session open
                        </span>
                        <span className="num">
                          {openSession.savedSets} {openSession.savedSets === 1 ? "set" : "sets"}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-caption font-medium text-primary">
                        {openSession.sessionName.split(" — ")[0]}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                        Resume workout <ArrowRight className="size-3" aria-hidden />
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
                      className="missed-shortcut flex min-h-touch items-center justify-between gap-2 rounded-control border px-3 py-2 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="missed-dot size-2 shrink-0 rounded-full" aria-hidden />
                        <span className="truncate tabular-nums">Missed this week ({missedSetsThisWeek})</span>
                      </span>
                      <ArrowRight className="size-3.5 shrink-0" aria-hidden />
                    </Link>
                  </SheetClose>
                </div>
              ) : null}

              <nav aria-label="Primary" className="navigation-index flex-1 overflow-y-auto p-3">
                <ul className="space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const isActive = item === activeItem;
                    return (
                      <li key={item.href}>
                        <SheetClose asChild>
                          <Link
                            href={item.href}
                            data-tone={routeTone(item.href)}
                            aria-current={isActive ? "page" : undefined}
                            className={cn(
                              "flex min-h-touch items-center gap-3 rounded-control px-3 text-row font-medium transition-colors",
                              isActive
                                ? "bg-ink text-ink-text"
                                : "text-secondary hover:bg-sunken hover:text-primary"
                            )}
                          >
                            <item.icon size={18} strokeWidth={1.8} aria-hidden />
                            <span>{item.label}</span>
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
                      className="flex min-h-touch items-center gap-3 rounded-control px-3 text-row font-medium text-secondary transition-colors hover:bg-sunken hover:text-primary"
                    >
                      <Smartphone className="size-4 shrink-0 text-tertiary" aria-hidden />
                      <span>Android APK &amp; sync</span>
                    </Link>
                  </SheetClose>
                </div>
              </nav>
              <div className="border-t border-rule p-3">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                  className="mb-1 flex min-h-touch w-full items-center gap-3 rounded-control px-3 text-row text-secondary hover:bg-sunken hover:text-primary"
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
                    className="flex min-h-touch w-full items-center gap-3 rounded-control px-3 text-row text-secondary hover:bg-sunken hover:text-primary"
                  >
                    <LogOut className="size-4" /> Sign out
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
