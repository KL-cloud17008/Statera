"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteWeightEntry } from "@/actions/weight";
import { WeightEntryForm } from "@/components/weight/WeightEntryForm";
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
import { formatBodyweight, formatBodyweightSecondary } from "@/lib/units";
import { cn } from "@/lib/utils";
import {
  computeEntryDeltas,
  filterWeightHistory,
  getNewLowEntryIds,
  groupWeightEntriesByMonth,
  type SerializedWeightEntry,
  type WeightHistoryFilter,
} from "@/lib/weight";

/* Desktop: Date | Details/Badges/Notes | Weight + Delta + Secondary | Edit/Delete */
const ENTRY_COLUMNS_MOBILE = "minmax(0,1fr) auto";
const ENTRY_COLUMNS = "minmax(6.75rem,8rem) minmax(0,1fr) minmax(0,13.5rem) 5.75rem";

const FILTER_OPTIONS: ReadonlyArray<{ value: WeightHistoryFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "fasting", label: "Fasting" },
  { value: "new_lows", label: "New lows" },
  { value: "with_notes", label: "With notes" },
];

export function WeightHistoryList({
  entries,
  timezone,
}: {
  entries: SerializedWeightEntry[];
  timezone?: string;
}) {
  const [activeFilter, setActiveFilter] = useState<WeightHistoryFilter>("all");
  const [visibleCount, setVisibleCount] = useState(30);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editScroll = useRef<number | null>(null);
  function toggleEdit(id: string | null) {
    editScroll.current = window.scrollY;
    setEditingId(id);
  }
  useLayoutEffect(() => {
    if (editScroll.current == null) return;
    window.scrollTo({ top: editScroll.current, behavior: "instant" });
    editScroll.current = null;
  }, [editingId]);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const sortedEntries = useMemo(
    () =>
      [...entries].sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          b.createdAt.localeCompare(a.createdAt) ||
          b.id.localeCompare(a.id)
      ),
    [entries]
  );

  const newLowIds = useMemo(() => getNewLowEntryIds(sortedEntries), [sortedEntries]);
  const entryDeltas = useMemo(() => computeEntryDeltas(sortedEntries), [sortedEntries]);

  const filterCounts = useMemo<Record<WeightHistoryFilter, number>>(
    () => ({
      all: sortedEntries.length,
      fasting: sortedEntries.filter((entry) => entry.status === "FASTING").length,
      new_lows: newLowIds.size,
      with_notes: sortedEntries.filter((entry) => Boolean(entry.notes?.trim())).length,
    }),
    [sortedEntries, newLowIds]
  );

  const filteredEntries = useMemo(
    () => filterWeightHistory(sortedEntries, activeFilter, newLowIds),
    [sortedEntries, activeFilter, newLowIds]
  );

  const monthGroups = useMemo(
    () => groupWeightEntriesByMonth(filteredEntries.slice(0, visibleCount)),
    [filteredEntries, visibleCount]
  );

  const deletingEntry = entries.find((entry) => entry.id === deleteId);

  function handleSelectFilter(nextFilter: WeightHistoryFilter) {
    setActiveFilter(nextFilter);
    setVisibleCount(30);
    setEditingId(null);
  }

  async function handleDelete() {
    if (!deleteId || isDeleting) {
      return;
    }

    setIsDeleting(true);
    try {
      const formData = new FormData();
      formData.set("id", deleteId);
      const result = await deleteWeightEntry(formData);
      if (result?.error) {
        toast.error(result.error);
      } else {
        toast.success("Entry deleted");
        setDeleteId(null);
      }
    } catch {
      toast.error("Delete could not be confirmed. Check your connection and retry.");
    } finally {
      setIsDeleting(false);
    }
  }

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="No weigh-ins yet"
        description="Save a weigh-in to start your history."
      />
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter weight history"
          className="flex flex-wrap gap-1.5"
        >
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
                <span
                  className={cn(
                    "text-[11px]",
                    active ? "text-on-ink/80" : "text-tertiary"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-panel border border-dashed border-rule bg-sunken px-4 py-6 text-center">
          <p className="text-row text-secondary">No weigh-ins match this filter.</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => handleSelectFilter("all")}
          >
            Show all weigh-ins
          </Button>
        </div>
      ) : (
        <div className="[overflow-anchor:none] overflow-x-clip rounded-panel border border-rule bg-raised">
          <Rows
            columns={ENTRY_COLUMNS_MOBILE}
            mdColumns={ENTRY_COLUMNS}
            head={
              <>
                <span className="hidden md:block">Date</span>
                <span className="hidden md:block">Details</span>
                <span className="md:text-right">Weight</span>
                <span className="sr-only">Actions</span>
              </>
            }
          >
            {monthGroups.flatMap((group) => [
              <div
                key={`month-${group.monthKey}`}
                className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-rule bg-sunken px-3 py-2 md:top-0"
              >
                <span className="text-row font-semibold text-primary">
                  {group.monthLabel}
                </span>
                <button type="button" className="min-h-11 rounded-control px-2 text-caption font-medium text-accent md:hidden"
                  onClick={() => {
                    document.getElementById("quick-add")?.scrollIntoView();
                    document.getElementById("weight-quick-input")?.focus({ preventScroll: true });
                  }}>
                  Log weigh-in ↑
                </button>
                <span className="num hidden text-caption text-secondary md:inline">
                  {group.count} {group.count === 1 ? "weigh-in" : "weigh-ins"} · avg{" "}
                  {formatBodyweight(group.averageWeight)}
                </span>
              </div>,
              ...group.entries.map((entry) => {
                if (editingId === entry.id) {
                  return (
                    <div key={entry.id} className="px-3 py-2">
                      <WeightEntryForm
                        editEntry={entry}
                        onDone={() => toggleEdit(null)}
                        timezone={timezone}
                      />
                    </div>
                  );
                }

                const delta = entryDeltas.get(entry.id) ?? null;
                const isNewLow = newLowIds.has(entry.id);
                const formattedDate = formatRowDate(entry.date);
                const secondaryWeight = formatBodyweightSecondary(entry.weight);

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

                    {/* Desktop Details / Badges / Notes Column */}
                    <span className="hidden min-w-0 md:block">
                      <EntryBadges
                        entry={entry}
                        isNewLow={isNewLow}
                        className="flex flex-wrap items-center gap-1.5"
                      />
                      {entry.notes?.trim() ? (
                        <Sub
                          hideOnDesktop={false}
                          className="mt-1 block truncate text-caption text-tertiary"
                        >
                          {entry.notes.trim()}
                        </Sub>
                      ) : !isNewLow &&
                        entry.status === "NORMAL" &&
                        entry.bodyFatPercent == null ? (
                        <span className="text-caption text-faint">—</span>
                      ) : null}
                    </span>

                    {/* Weight + Delta + Secondary (Desktop) / Unified Mobile Summary Cell */}
                    <span className="min-w-0 md:text-right">
                      <span className="mb-1 block text-caption font-medium text-tertiary md:hidden">
                        {formattedDate}
                      </span>
                      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 md:justify-end">
                        <Num className="text-left font-semibold md:text-right">
                          {formatBodyweight(entry.weight)}
                        </Num>
                        <EntryDelta delta={delta} />
                      </span>
                      {secondaryWeight ? (
                        <Sub
                          hideOnDesktop={false}
                          className="mt-0.5 block whitespace-normal leading-tight"
                        >
                          {secondaryWeight}
                        </Sub>
                      ) : null}
                      <EntryBadges
                        entry={entry}
                        isNewLow={isNewLow}
                        className="mt-2 flex flex-wrap items-center gap-1.5 md:hidden"
                      />
                      {entry.notes?.trim() ? (
                        <Sub
                          hideOnDesktop
                          className="mt-1.5 block whitespace-normal text-caption text-tertiary"
                        >
                          {entry.notes.trim()}
                        </Sub>
                      ) : null}
                    </span>

                    {/* Edit / Delete Controls */}
                    <span className="flex shrink-0 items-center justify-end gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-11"
                        onClick={() => toggleEdit(entry.id)}
                        aria-label={`Edit weight entry for ${entry.date}`}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-11 text-critical hover:text-critical"
                        onClick={() => setDeleteId(entry.id)}
                        aria-label={`Delete weight entry for ${entry.date}`}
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
          Show more weigh-ins{" "}
          <span className="text-caption text-secondary">
            ({filteredEntries.length - visibleCount} remaining)
          </span>
        </Button>
      ) : null}

      <Dialog open={deleteId != null} onOpenChange={() => !isDeleting && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this entry?</DialogTitle>
            <DialogDescription>
              {deletingEntry
                ? `Remove the ${formatBodyweight(deletingEntry.weight)} weigh-in from ${deletingEntry.date}? This action cannot be undone.`
                : "This action cannot be undone."}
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
              {isDeleting ? "Deleting..." : "Delete entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EntryBadges({
  entry,
  isNewLow,
  className,
}: {
  entry: SerializedWeightEntry;
  isNewLow: boolean;
  className?: string;
}) {
  const showStatus = entry.status === "FASTING" || entry.status === "BASELINE";
  const showBf = entry.bodyFatPercent != null;
  if (!showStatus && !isNewLow && !showBf) {
    return null;
  }

  return (
    <span className={className}>
      {entry.status === "FASTING" ? <Badge variant="secondary">Fasting</Badge> : null}
      {entry.status === "BASELINE" ? <Badge variant="accent">Baseline</Badge> : null}
      {isNewLow ? <Badge variant="accent">New low</Badge> : null}
      {showBf ? (
        <span className="num text-caption text-secondary">
          {entry.bodyFatPercent}% BF
        </span>
      ) : null}
    </span>
  );
}

function EntryDelta({ delta }: { delta: number | null }) {
  if (delta == null) {
    return null;
  }

  const label =
    delta < 0
      ? `−${Math.abs(delta).toFixed(1)} lb`
      : delta > 0
        ? `+${delta.toFixed(1)} lb`
        : "0.0 lb";

  const toneClass =
    delta < 0
      ? "text-emerald-700 dark:text-emerald-300"
      : delta > 0
        ? "text-amber-800 dark:text-amber-300"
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
