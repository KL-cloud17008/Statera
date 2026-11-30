"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, Check, Loader2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteStepsEntry } from "@/actions/steps";
import { revertStepDateToAutoSync } from "@/actions/step-sync";
import { StepsEntryForm } from "@/components/steps/StepsEntryForm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Num, Row, Rows } from "@/components/ui/ledger";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import type { StepDayProvenance } from "@/lib/step-sync/status";

const HISTORY_COLUMNS = "minmax(0,1fr) minmax(0,6rem) auto";

type StepsEntry = {
  id: string;
  date: string;
  steps: number | null;
};

export function StepsHistoryList({
  entries,
  timezone,
  goal,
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
  const [visibleCount, setVisibleCount] = useState(14);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [revertingDate, setRevertingDate] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const deletingEntry = entries.find((entry) => entry.id === deleteId);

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
      <Rows
        columns={HISTORY_COLUMNS}
        head={
          <>
            <span>Date</span>
            <span className="text-right">Steps</span>
            <span />
          </>
        }
      >
        {entries.slice(0, visibleCount).map((entry) => {
          const label = new Date(`${entry.date}T12:00:00`).toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
          });
          const source = provenanceByDate?.[entry.date];
          const canRevert =
            paired &&
            source === "manual" &&
            (!startedOn || entry.date >= startedOn);
          const goalMet = Boolean(goal && goal > 0 && (entry.steps ?? 0) >= goal);

          return editingId === entry.id ? (
            <StepsEntryForm
              key={entry.id}
              editEntry={entry}
              timezone={timezone}
              onDone={() => setEditingId(null)}
            />
          ) : (
            <Row key={entry.id} columns={HISTORY_COLUMNS} interactive className="group">
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="truncate text-secondary">{label}</span>
                {goalMet ? (
                  <span
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-accent"
                    title="Daily goal met"
                  >
                    <Check className="size-3" aria-hidden /> Goal
                  </span>
                ) : null}
                {source ? (
                  <Badge variant={source === "auto" ? "secondary" : "outline"} className="text-[10px]">
                    {source === "auto" ? "Auto" : "Manual"}
                  </Badge>
                ) : null}
              </span>
              <Num tone={goalMet ? "accent" : "primary"}>{(entry.steps ?? 0).toLocaleString()}</Num>
              <span className="flex justify-end gap-1">
                {canRevert ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-11 text-secondary hover:text-accent"
                    disabled={revertingDate === entry.date}
                    onClick={() => handleRevertDate(entry.date)}
                    title="Revert manual override back to automatic Samsung Health sync"
                    aria-label={`Revert ${label} back to automatic sync`}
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
                  aria-label={`Edit ${label} step entry`}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-11 text-critical hover:text-critical"
                  onClick={() => setDeleteId(entry.id)}
                  aria-label={`Delete ${label} step entry`}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </span>
            </Row>
          );
        })}
      </Rows>
      {entries.length > visibleCount ? (
        <Button
          type="button"
          variant="secondary"
          className="mt-4 w-full sm:w-auto"
          onClick={() => setVisibleCount((count) => count + 14)}
        >
          Show more entries <span className="text-caption">({entries.length - visibleCount} remaining)</span>
        </Button>
      ) : null}

      <Dialog open={deleteId != null} onOpenChange={(open) => !open && !isDeleting && setDeleteId(null)}>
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
            <Button type="button" variant="secondary" onClick={() => setDeleteId(null)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button type="button" variant="critical" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Delete entry
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
