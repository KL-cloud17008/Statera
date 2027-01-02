"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, Check, Loader2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteStepsEntry } from "@/actions/steps";
import { revertStepDateToAutoSync } from "@/actions/step-sync";
import { useAppSettings } from "@/components/settings/AppSettingsProvider";
import { StepsEntryForm } from "@/components/steps/StepsEntryForm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Num, Row, Rows, Sub } from "@/components/ui/ledger";
import type { StepDayProvenance } from "@/lib/step-sync/status";
import { formatDistance } from "@/lib/units";
import { cn } from "@/lib/utils";

/* Desktop: Date | Goal & Source | Steps + Delta + Distance | Actions */
const ENTRY_COLUMNS_MOBILE = "minmax(0,1fr) auto";
const ENTRY_COLUMNS = "minmax(7.25rem,8.5rem) minmax(0,1fr) minmax(0,13rem) 8.5rem";

type StepsHistoryFilter = "all" | "goal_hit" | "manual";

const FILTER_OPTIONS: ReadonlyArray<{ value: StepsHistoryFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "goal_hit", label: "Goal hit" },
  { value: "manual", label: "Manual" },
];

type StepsEntry = {
  id: string;
  date: string;
  steps: number | null;
};

type StepsMonthGroup = {
  monthKey: string;
  monthLabel: string;
  count: number;
  averageSteps: number;
  goalHitCount: number;
  entries: StepsEntry[];
};

export function StepsHistoryList({
  entries,
  timezone,
  goal = 0,
  paired = false,
  startedOn = null,
  provenanceByDate,
}: {
  entries: StepsEntry[];
  timezone?: string;
  goal?: number;
  paired?: boolean;
  startedOn?: string | null;
  provenanceByDate?: Record<string, StepDayProvenance>;
}) {
  const router = useRouter();
  const { settings } = useAppSettings();
  const [activeFilter, setActiveFilter] = useState<StepsHistoryFilter>("all");
  const [visibleCount, setVisibleCount] = useState(30);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [revertingDate, setRevertingDate] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const sortedEntries = useMemo(
    () => [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [entries]
  );

  const filterCounts = useMemo<Record<StepsHistoryFilter, number>>(() => {
    let goalHit = 0;
    let manual = 0;
    for (const entry of sortedEntries) {
      if (goal > 0 && (entry.steps ?? 0) >= goal) {
        goalHit += 1;
      }
      const source = provenanceByDate?.[entry.date];
      if (source === "manual" || (!paired && !source)) {
        manual += 1;
      }
    }
    return {
      all: sortedEntries.length,
      goal_hit: goalHit,
      manual,
    };
  }, [sortedEntries, goal, provenanceByDate, paired]);

  const filteredEntries = useMemo(() => {
    if (activeFilter === "goal_hit") {
      return sortedEntries.filter((entry) => goal > 0 && (entry.steps ?? 0) >= goal);
    }
    if (activeFilter === "manual") {
      return sortedEntries.filter((entry) => {
        const source = provenanceByDate?.[entry.date];
        return source === "manual" || (!paired && !source);
      });
    }
    return sortedEntries;
  }, [sortedEntries, activeFilter, goal, provenanceByDate, paired]);

  const monthGroups = useMemo<StepsMonthGroup[]>(() => {
    const groups = new Map<string, StepsEntry[]>();
    for (const entry of filteredEntries.slice(0, visibleCount)) {
      const monthKey = entry.date.slice(0, 7);
      const list = groups.get(monthKey) ?? [];
      list.push(entry);
      groups.set(monthKey, list);
    }

    return Array.from(groups.entries()).map(([monthKey, groupEntries]) => {
      const [year, month] = monthKey.split("-").map(Number);
      const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      });
      const total = groupEntries.reduce((sum, item) => sum + (item.steps ?? 0), 0);
      const goalHitCount = groupEntries.filter(
        (item) => goal > 0 && (item.steps ?? 0) >= goal
      ).length;
      return {
        monthKey,
        monthLabel,
        count: groupEntries.length,
        averageSteps: Math.round(total / Math.max(1, groupEntries.length)),
        goalHitCount,
        entries: groupEntries,
      };
    });
  }, [filteredEntries, visibleCount, goal]);

  const deletingEntry = entries.find((entry) => entry.id === deleteId);

  function handleSelectFilter(nextFilter: StepsHistoryFilter) {
    setActiveFilter(nextFilter);
    setVisibleCount(30);
    setEditingId(null);
  }

  async function handleDelete() {
    if (!deleteId || isDeleting) {
      return;
    }

    setIsDeleting(true);
    const formData = new FormData();
    formData.set("id", deleteId);
    try {
      const result = await deleteStepsEntry(formData);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setDeleteId(null);
      toast.success("Step entry deleted");
    } catch {
      toast.error("Delete could not be confirmed. Check your connection and retry.");
    } finally {
      setIsDeleting(false);
    }
  }

  function handleRevertDate(date: string) {
    if (revertingDate) return;
    setRevertingDate(date);
    startTransition(async () => {
      const form = new FormData();
      form.set("date", date);
      try {
        const res = await revertStepDateToAutoSync(form);
        if (res.error) {
          toast.error(res.error);
          return;
        }
        toast.success(
          res.restoredSteps != null
            ? `Restored ${res.restoredSteps.toLocaleString()} synced steps for ${date}`
            : `Re-enabled automatic step sync for ${date}`
        );
        router.refresh();
      } catch {
        toast.error("Could not revert to automatic sync. Check your connection and retry.");
      } finally {
        setRevertingDate(null);
      }
    });
  }

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={CalendarRange}
        title="No logged step entries"
        description="Start with today's total or add past days to build a movement history."
      />
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter step history" className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((option) => {
            const active = activeFilter === option.value;
            const count = filterCounts[option.value];
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectFilter(option.value)}
                className={cn(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-control border px-3 text-caption font-medium tabular-nums transition-colors",
                  active
                    ? "border-transparent bg-ink text-on-ink"
                    : "border-rule bg-raised text-secondary hover:border-rule-strong hover:bg-row-hover hover:text-primary"
                )}
              >
                <span>{option.label}</span>
                <span className={cn("text-[11px]", active ? "text-on-ink/80" : "text-tertiary")}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-panel border border-dashed border-rule bg-sunken px-4 py-6 text-center">
          <p className="text-row text-secondary">No step entries match this filter.</p>
          <Button type="button" variant="secondary" onClick={() => handleSelectFilter("all")}>
            Show all entries
          </Button>
        </div>
      ) : (
        <div className="overflow-x-clip rounded-panel border border-rule bg-raised">
          <Rows
            columns={ENTRY_COLUMNS_MOBILE}
            mdColumns={ENTRY_COLUMNS}
            head={
              <>
                <span className="hidden md:block">Date</span>
                <span className="hidden md:block">Status &amp; source</span>
                <span className="md:text-right">Steps</span>
                <span className="sr-only">Actions</span>
              </>
            }
          >
            {monthGroups.flatMap((group) => [
              <div
                key={`month-${group.monthKey}`}
                className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-rule bg-sunken px-3 py-2 md:top-0"
              >
                <span className="text-row font-semibold text-primary">{group.monthLabel}</span>
                <span className="num text-caption text-secondary whitespace-normal">
                  {group.count} {group.count === 1 ? "day" : "days"} · avg{" "}
                  {group.averageSteps.toLocaleString()}
                  {goal > 0 ? ` · ${group.goalHitCount} goal` : ""}
                </span>
              </div>,
              ...group.entries.map((entry) => {
                if (editingId === entry.id) {
                  return (
                    <div key={entry.id} className="px-3 py-2">
                      <StepsEntryForm
                        editEntry={entry}
                        timezone={timezone}
                        onDone={() => setEditingId(null)}
                      />
                    </div>
                  );
                }

                const formattedDate = formatRowDate(entry.date);
                const steps = entry.steps ?? 0;
                const source: StepDayProvenance =
                  provenanceByDate?.[entry.date] ?? "manual";
                const canRevert =
                  paired &&
                  provenanceByDate?.[entry.date] === "manual" &&
                  (!startedOn || entry.date >= startedOn);
                const goalMet = goal > 0 && steps >= goal;
                const goalPct = goal > 0 ? Math.round((steps / goal) * 100) : null;
                const goalDelta = goal > 0 ? steps - goal : null;
                const distanceLabel = formatDistance(steps, settings.distanceUnit);

                return (
                  <Row
                    key={entry.id}
                    columns={ENTRY_COLUMNS_MOBILE}
                    mdColumns={ENTRY_COLUMNS}
                    interactive
                    className="group px-3"
                  >
                    {/* Desktop Date Column */}
                    <span className="hidden min-w-0 text-row font-medium text-secondary md:block">
                      {formattedDate}
                    </span>

                    {/* Desktop Status & Source Column (never blank) */}
                    <span className="hidden min-w-0 md:flex md:flex-wrap md:items-center md:gap-1.5">
                      <EntryBadges
                        source={source}
                        goalMet={goalMet}
                        goalPct={goalPct}
                        className="flex flex-wrap items-center gap-1.5"
                      />
                    </span>

                    {/* Steps + Goal Delta + Distance (Desktop) / Unified Mobile Summary Cell */}
                    <span className="min-w-0 md:text-right">
                      <span className="mb-1 block text-caption font-medium text-tertiary md:hidden">
                        {formattedDate}
                      </span>
                      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 md:justify-end">
                        <Num
                          tone={goalMet ? "accent" : "primary"}
                          className="text-left font-semibold md:text-right"
                        >
                          {steps.toLocaleString()}
                        </Num>
                        <GoalDelta delta={goalDelta} />
                      </span>
                      <Sub
                        hideOnDesktop={false}
                        className="mt-0.5 block whitespace-normal leading-tight"
                      >
                        {distanceLabel}
                      </Sub>
                      <EntryBadges
                        source={source}
                        goalMet={goalMet}
                        goalPct={goalPct}
                        className="mt-2 flex flex-wrap items-center gap-1.5 md:hidden"
                      />
                    </span>

                    {/* Actions */}
                    <span className="flex shrink-0 items-center justify-end gap-0.5">
                      {canRevert ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="size-11 text-secondary hover:text-accent"
                          disabled={revertingDate === entry.date}
                          onClick={() => handleRevertDate(entry.date)}
                          title="Revert manual override back to automatic Samsung Health sync"
                          aria-label={`Revert ${formattedDate} back to automatic sync`}
                        >
                          {revertingDate === entry.date ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="size-3.5" />
                          )}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-11"
                        onClick={() => setEditingId(entry.id)}
                        aria-label={`Edit ${formattedDate} step entry`}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-11 text-critical hover:text-critical"
                        onClick={() => setDeleteId(entry.id)}
                        aria-label={`Delete ${formattedDate} step entry`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </span>
                  </Row>
                );
              }),
            ])}
          </Rows>
        </div>
      )}

      {filteredEntries.length > visibleCount ? (
        <Button
          type="button"
          variant="secondary"
          className="mt-4 w-full sm:w-auto"
          onClick={() => setVisibleCount((count) => count + 30)}
        >
          Show more entries{" "}
          <span className="text-caption text-secondary">
            ({filteredEntries.length - visibleCount} remaining)
          </span>
        </Button>
      ) : null}

      <Dialog
        open={deleteId != null}
        onOpenChange={(open) => !open && !isDeleting && setDeleteId(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this step entry?</DialogTitle>
            <DialogDescription>
              {deletingEntry
                ? `This removes ${(deletingEntry.steps ?? 0).toLocaleString()} steps recorded for ${deletingEntry.date}.`
                : "This removes the recorded step count for that day."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeleteId(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="critical"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Delete entry
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EntryBadges({
  source,
  goalMet,
  goalPct,
  className,
}: {
  source: StepDayProvenance;
  goalMet: boolean;
  goalPct: number | null;
  className?: string;
}) {
  return (
    <span className={className}>
      {goalMet ? (
        <Badge variant="accent">
          <Check className="size-3" aria-hidden /> Goal hit
        </Badge>
      ) : goalPct != null ? (
        <span className="num text-caption text-tertiary">{goalPct}% of goal</span>
      ) : null}
      <Badge variant={source === "auto" ? "secondary" : "outline"}>
        {source === "auto" ? "Auto" : "Manual"}
      </Badge>
    </span>
  );
}

function GoalDelta({ delta }: { delta: number | null }) {
  if (delta == null) return null;

  const label =
    delta > 0
      ? `+${delta.toLocaleString()}`
      : delta < 0
        ? `−${Math.abs(delta).toLocaleString()}`
        : "Exact";

  const toneClass =
    delta >= 0
      ? "text-emerald-700 dark:text-emerald-300"
      : "text-tertiary";

  return <span className={cn("num text-caption font-medium", toneClass)}>{label}</span>;
}

function formatRowDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
