"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { openTodaysWorkout } from "@/actions/workout";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  ClipboardList,
  Download,
  ListChecks,
  Footprints,
  Moon,
  PersonStanding,
  Play,
  Scale,
  Search,
  Settings,
  Sun,
} from "lucide-react";
import {
  OPEN_COMMAND_PALETTE_EVENT,
  OPEN_EXERCISE_INSIGHT_EVENT,
  type OpenExerciseInsightDetail,
} from "@/components/layout/command-events";
import type { OpenSessionIndicator } from "@/components/layout/DesktopSidebar";
import { useTheme } from "@/components/layout/ThemeProvider";
import { ExerciseInsightSheet } from "@/components/workout/ExerciseInsightSheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DEFAULT_WORKOUT_PLAN } from "@/lib/default-workout-plan";
import { DEFAULT_EXERCISE_LIBRARY } from "@/lib/exercise-library";
import { cn } from "@/lib/utils";

type CommandItem = {
  id: string;
  group: "Actions" | "Navigation" | "Exercises";
  label: string;
  subtitle: string;
  keywords: string;
  icon: typeof Search;
  onSelect: () => void;
};

export function CommandPalette({
  movements,
  openSession = null,
  missedSetsThisWeek = 0,
}: {
  movements: string[];
  openSession?: OpenSessionIndicator;
  missedSetsThisWeek?: number;
}) {
  const router = useRouter();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [help, setHelp] = useState(false);
  const starting = useRef(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [insightTarget, setInsightTarget] = useState<OpenExerciseInsightDetail | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "?" && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.altKey &&
          !(event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]'))) {
        event.preventDefault();
        setHelp(current => !current);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setHelp(false);
        setOpen((current) => !current);
        setQuery("");
        setActiveIndex(0);
      }
    };
    const handleCustomOpen = () => {
      setOpen(true);
      setQuery("");
      setActiveIndex(0);
    };
    const handleOpenExercise = (event: Event) => {
      const custom = event as CustomEvent<OpenExerciseInsightDetail>;
      if (custom.detail?.exerciseName) {
        setInsightTarget(custom.detail);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, handleCustomOpen);
    window.addEventListener(OPEN_EXERCISE_INSIGHT_EVENT, handleOpenExercise);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, handleCustomOpen);
      window.removeEventListener(OPEN_EXERCISE_INSIGHT_EVENT, handleOpenExercise);
    };
  }, []);

  useEffect(() => {
    if (open) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  const exerciseCatalogue = useMemo(() => {
    const byName = new Map<string, { name: string; cues: string | null; subtitle: string }>();
    for (const day of DEFAULT_WORKOUT_PLAN) {
      for (const ex of day.exercises) {
        if (!byName.has(ex.exerciseName)) {
          byName.set(ex.exerciseName, {
            name: ex.exerciseName,
            cues: ex.cues,
            subtitle: `${ex.sets} × ${ex.reps}${ex.targetRPE ? ` · RPE ${ex.targetRPE}` : ""}`,
          });
        }
      }
    }
    for (const item of DEFAULT_EXERCISE_LIBRARY) {
      if (!byName.has(item.name)) {
        byName.set(item.name, {
          name: item.name,
          cues: null,
          subtitle: `${item.muscleGroup} · ${item.defaultReps}`,
        });
      }
    }
    for (const name of movements) {
      if (!byName.has(name)) byName.set(name, { name, cues: null, subtitle: "Logged movement" });
    }
    return [...byName.values()];
  }, [movements]);

  const commands = useMemo<CommandItem[]>(() => {
    const go = (href: string) => {
      setOpen(false);
      if (href.endsWith("#quick-add") && location.pathname === href.split("#")[0]) {
        window.history.replaceState(null, "", href);
        requestAnimationFrame(() => window.dispatchEvent(new Event("ledger:quick-add")));
      } else {
        router.push(href);
      }
    };

    const actionItems: CommandItem[] = [
      {
        id: "action-workout",
        group: "Actions",
        label: openSession ? `Resume workout: ${openSession.sessionName.split(" — ")[0]}` : "Start or open today's workout",
        subtitle: openSession ? `${openSession.savedSets} sets saved` : "Today's training protocol",
        keywords: "start resume workout session gym lift today",
        icon: Play,
        onSelect: async () => {
          if (openSession) return go("/workout");
          if (starting.current) return;
          starting.current = true;
          setOpen(false);
          const id = toast.loading("Opening today’s training…");
          try {
            const result = await openTodaysWorkout();
            if (result.error || !result.href) toast.error(result.error ?? "Could not open training");
            else {
              router.push(result.href);
              router.refresh();
            }
          } catch {
            toast.error("Could not open training. Check your connection and retry.");
          } finally {
            starting.current = false;
            toast.dismiss(id);
          }
        },
      },
      ...(missedSetsThisWeek > 0
        ? [
            {
              id: "action-missed-this-week",
              group: "Actions" as const,
              label: `Missed this week (${missedSetsThisWeek} ${missedSetsThisWeek === 1 ? "set" : "sets"})`,
              subtitle: "Jump to weekly catch-up & gym checklist on Training",
              keywords: "missed catch up deficit sets this week checklist",
              icon: AlertCircle,
              onSelect: () => go("/workout#missed-this-week"),
            },
          ]
        : []),
      {
        id: "action-analytics",
        group: "Actions",
        label: "Open Training Analytics & Insights",
        subtitle: "Weekly working sets, compliance, skipped-exercise detector & PRs",
        keywords: "analytics insights volume compliance skipped pr e1rm chart",
        icon: BarChart3,
        onSelect: () => go("/workout/analytics"),
      },
      {
        id: "action-steps",
        group: "Actions",
        label: "Log today's steps",
        subtitle: "Jump to step count entry",
        keywords: "log steps walking count samsung health",
        icon: Footprints,
        onSelect: () => go("/steps#quick-add"),
      },
      {
        id: "action-weight",
        group: "Actions",
        label: "Log today's weight",
        subtitle: "Record bodyweight in lb with kg/stone conversion",
        keywords: "log weight weigh-in scale pounds kg",
        icon: Scale,
        onSelect: () => go("/weight#quick-add"),
      },
      {
        id: "action-journal",
        group: "Actions",
        label: "Log recovery & supplements",
        subtitle: "Energy, soreness, sleep & supplement entries",
        keywords: "supplements recovery sleep soreness journal creatine",
        icon: BookOpen,
        onSelect: () => go("/workout/journal"),
      },
      {
        id: "action-pain",
        group: "Actions",
        label: "Update foot / lower-back pain check-in",
        subtitle: "Mobility readiness & pain-gating check-in",
        keywords: "pain check-in foot sole ankle lower back readiness",
        icon: PersonStanding,
        onSelect: () => go("/mobility#pain-check-in"),
      },
      {
        id: "action-export",
        group: "Actions",
        label: "Export portable CSV or JSON backup",
        subtitle: "Download workouts, steps, and weigh-ins",
        keywords: "export csv json backup download data settings",
        icon: Download,
        onSelect: () => go("/settings#data"),
      },
      {
        id: "action-theme",
        group: "Actions",
        label: resolvedTheme === "dark" ? "Switch to Light theme" : "Switch to Dark theme",
        subtitle: "Toggle editorial light or warm-obsidian dark palette",
        keywords: "theme dark light mode appearance contrast",
        icon: resolvedTheme === "dark" ? Sun : Moon,
        onSelect: () => {
          toggleTheme();
          setOpen(false);
        },
      },
    ];

    const navItems: CommandItem[] = [
      { id: "nav-dashboard", group: "Navigation", label: "Dashboard", subtitle: "Today's training & mobility", keywords: "home dashboard overview", icon: ListChecks, onSelect: () => go("/") },
      { id: "nav-plan", group: "Navigation", label: "Full Training Plan", subtitle: "Mon–Sat training · Sunday Complete Rest", keywords: "full plan programme schedule sunday monday tuesday wednesday thursday friday saturday", icon: ClipboardList, onSelect: () => go("/workout/plan") },
      { id: "nav-history", group: "Navigation", label: "Training History", subtitle: "Past sessions, date corrections & set edits", keywords: "history calendar past sessions edit date", icon: Calendar, onSelect: () => go("/workout/history") },
      { id: "nav-mobility", group: "Navigation", label: "Mobility & Home Core", subtitle: "Primers, later recovery, back care & home core", keywords: "mobility primer stretch recovery home core", icon: PersonStanding, onSelect: () => go("/mobility") },
      { id: "nav-flex", group: "Navigation", label: "Flexibility & Balance", subtitle: "Reference standards & progression", keywords: "flexibility balance ankle reference", icon: PersonStanding, onSelect: () => go("/flexibility-balance") },
      { id: "nav-steps", group: "Navigation", label: "Steps", subtitle: "Daily step ledger, streak & monthly heatmap", keywords: "steps walking streak heatmap", icon: Footprints, onSelect: () => go("/steps") },
      { id: "nav-weight", group: "Navigation", label: "Weight", subtitle: "Weigh-ins, goal & history", keywords: "weight bodyfat trend chart", icon: Scale, onSelect: () => go("/weight") },
      { id: "nav-settings", group: "Navigation", label: "Settings", subtitle: "Profile, targets, units & backups", keywords: "settings profile timezone units", icon: Settings, onSelect: () => go("/settings") },
    ];

    const exerciseItems: CommandItem[] = exerciseCatalogue.map((ex) => ({
      id: `ex-${ex.name}`,
      group: "Exercises",
      label: ex.name,
      subtitle: `PR & progression · ${ex.subtitle}`,
      keywords: `pr exercise progression form guide history ${ex.name.toLowerCase()}`,
      icon: ListChecks,
      onSelect: () => go(`/workout/exercise/${encodeURIComponent(ex.name)}`),
    }));

    return [...actionItems, ...navItems, ...exerciseItems];
  }, [exerciseCatalogue, missedSetsThisWeek, openSession, resolvedTheme, router, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Show top actions + navigation + 6 featured programme exercises by default
      return commands.filter((item) => item.group !== "Exercises").concat(
        commands.filter((item) => item.group === "Exercises").slice(0, 6)
      );
    }
    const terms = q.split(/\s+/);
    return commands
      .filter((item) => {
        const hay = `${item.label} ${item.subtitle} ${item.keywords}`.toLowerCase();
        return terms.every((term) => hay.includes(term));
      })
      .slice(0, 24);
  }, [commands, query]);

  const clampedIndex = filtered.length ? Math.min(activeIndex, filtered.length - 1) : 0;

  useEffect(() => {
    if (open) document.getElementById("command-" + clampedIndex)?.scrollIntoView({ block: "nearest" });
  }, [clampedIndex, open, query]);

  return (
    <>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="max-w-md rounded-panel border border-rule bg-raised">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>Use the workout keys during a live session, outside text fields.</DialogDescription>
          </DialogHeader>
          <dl className="divide-y divide-rule text-row">
            {[
              ["Ctrl / ⌘ + K", "Quick actions and movement search"],
              ["↑ ↓ · Enter", "Select and run a command"],
              ["? · Esc", "Show shortcuts · Close"],
              ["[  ]", "Previous or next exercise"],
              ["P", "Match last session"],
              ["R", "Start prescribed rest"],
              ["E", "Edit last set"],
              ["H", "Exercise insights"],
            ].map(([key, label]) => (
              <div key={key} className="flex min-w-0 items-center justify-between gap-3 py-2">
                <dt className="text-secondary">{label}</dt>
                <dd><kbd className="whitespace-nowrap rounded-control bg-sunken px-2 py-1 text-caption">{key}</kbd></dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="max-w-xl gap-0 overflow-hidden rounded-panel border border-rule bg-raised p-0 shadow-overlay"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Quick jump command palette</DialogTitle>
            <DialogDescription>Jump to any page, workout action, or exercise form guide and history.</DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2.5 border-b border-rule bg-sunken/40 px-4 py-3">
            <Search className="size-4 shrink-0 text-tertiary" aria-hidden />
            <Input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
                } else if (event.key === "Enter" && filtered[clampedIndex]) {
                  event.preventDefault();
                  filtered[clampedIndex].onSelect();
                }
              }}
              placeholder="Jump to page, action, or exercise form guide…"
              aria-label="Search commands, pages, and exercises"
              className="h-10 border-0 bg-transparent px-0 text-body shadow-none focus-visible:outline-none"
            />
            <kbd className="hidden rounded-control border border-rule bg-raised px-1.5 py-0.5 font-mono text-[11px] font-medium text-tertiary sm:inline-block">
              Esc
            </kbd>
          </div>

          <div role="listbox" aria-label="Quick jump results" className="max-h-[min(26rem,65dvh)] overflow-y-auto p-2">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-caption text-secondary">
                No matching pages, actions, or exercises for &ldquo;{query}&rdquo;.
              </p>
            ) : (
              (["Actions", "Navigation", "Exercises"] as const).map((group) => {
                const items = filtered.filter((item) => item.group === group);
                if (!items.length) return null;
                return (
                  <div key={group} className="mb-2 last:mb-0">
                    <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-tertiary">
                      {group}
                    </p>
                    {items.map((item) => {
                      const idx = filtered.indexOf(item);
                      const active = idx === clampedIndex;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          id={"command-" + idx}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={item.onSelect}
                          className={cn(
                            "flex min-h-11 w-full items-center justify-between gap-3 rounded-control border px-2.5 py-2 text-left transition-colors motion-reduce:transition-none",
                            active
                              ? "border-accent-line/60 bg-accent-subtle text-primary"
                              : "border-transparent text-secondary hover:bg-sunken"
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon className={cn("size-4 shrink-0", active ? "text-accent" : "text-tertiary")} aria-hidden />
                            <span className="min-w-0">
                              <span className="block truncate text-row font-medium text-primary">{item.label}</span>
                              <span className="block truncate text-caption text-tertiary">{item.subtitle}</span>
                            </span>
                          </span>
                          <ArrowRight className={cn("size-3.5 shrink-0", active ? "text-accent" : "opacity-0")} aria-hidden />
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-rule bg-sunken/60 px-4 py-2 text-[11px] text-tertiary">
            <span>↑↓ navigate · Enter open</span>
            <span>Ctrl+K / ⌘K · ? shortcuts</span>
          </div>
        </DialogContent>
      </Dialog>

      <ExerciseInsightSheet
        open={insightTarget !== null}
        exerciseName={insightTarget?.exerciseName ?? null}
        cues={insightTarget?.cues}
        suggestion={insightTarget?.suggestion ?? null}
        onApplySuggestion={insightTarget?.onApplySuggestion}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setInsightTarget(null);
        }}
      />
    </>
  );
}
