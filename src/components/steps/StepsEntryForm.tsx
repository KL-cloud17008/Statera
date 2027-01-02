"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { logSteps, updateStepsEntry } from "@/actions/steps";
import { useAppSettings } from "@/components/settings/AppSettingsProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QuickDates } from "@/components/ui/QuickDates";
import { Label } from "@/components/ui/label";
import { getTodayDateString } from "@/lib/dates";
import { formatDistance } from "@/lib/units";
import { cn } from "@/lib/utils";

type StepsEntry = {
  id: string;
  date: string;
  steps: number | null;
};

export function StepsEntryForm({
  editEntry,
  onDone,
  timezone,
  initialDate,
  entries = [],
  selectedDate,
  onDateChange,
  focusRequest = 0,
  onPendingChange,
}: {
  editEntry?: StepsEntry;
  onDone?: () => void;
  timezone?: string;
  initialDate?: string;
  entries?: StepsEntry[];
  selectedDate?: string;
  onDateChange?: (date: string) => void;
  focusRequest?: number;
  onPendingChange?: (pending: boolean) => void;
}) {
  const { settings } = useAppSettings();
  const formRef = useRef<HTMLFormElement>(null);
  const stepsRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [isPending, setIsPending] = useState(false);
  const [feedback, setFeedback] = useState<{ date: string; error?: string; saved?: string } | null>(
    null
  );
  const today = getTodayDateString(timezone);
  const [localDate, setLocalDate] = useState(editEntry?.date ?? initialDate ?? today);
  const date = selectedDate ?? localDate;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [editSteps, setEditSteps] = useState(String(editEntry?.steps ?? ""));
  const existing = entries.find((entry) => entry.date === date);
  const steps = editEntry ? editSteps : drafts[date] ?? String(existing?.steps ?? "");
  const error = feedback?.date === date ? feedback.error : null;
  const saved = feedback?.date === date ? feedback.saved : null;

  const parsedSteps = steps.trim() !== "" ? Number(steps) : NaN;
  const distancePreview =
    Number.isFinite(parsedSteps) && parsedSteps >= 0
      ? `≈ ${formatDistance(parsedSteps, settings.distanceUnit)}`
      : "";

  useEffect(() => {
    if (!focusRequest) return;
    formRef.current?.scrollIntoView({ block: "center", behavior: "auto" });
    stepsRef.current?.focus({ preventScroll: true });
  }, [focusRequest]);

  function chooseDate(value: string) {
    setLocalDate(value);
    onDateChange?.(value);
    setFeedback(null);
  }

  function updateCount(value: string) {
    if (editEntry) setEditSteps(value);
    else setDrafts(current => ({ ...current, [date]: value }));
    setFeedback(null);
  }

  async function handleSubmit(formData: FormData) {
    if (savingRef.current) return;
    savingRef.current = true;
    setIsPending(true);
    onPendingChange?.(true);
    setFeedback(null);
    const submittedDate = String(formData.get("date"));
    if (editEntry) {
      formData.set("id", editEntry.id);
      formData.set("originalSteps", String(editEntry.steps));
      formData.set("originalDate", editEntry.date);
    }
    try {
      const result = await (editEntry ? updateStepsEntry(formData) : logSteps(formData));
      if (result.error) {
        setFeedback({ date: submittedDate, error: result.error });
        return;
      }
      const message = `${Number(formData.get("steps")).toLocaleString()} steps saved for ${formData.get("date")}`;
      setFeedback({ date: submittedDate, saved: message });
      setDrafts(current => {
        const next = { ...current };
        delete next[submittedDate];
        return next;
      });
      toast.success(message);
      onDone?.();
    } catch {
      setFeedback({
        date: submittedDate,
        error:
          "Save could not be confirmed. Your entry is still here; check your connection and retry.",
      });
    } finally {
      setIsPending(false);
      savingRef.current = false;
      onPendingChange?.(false);
    }
  }

  return (
    <div
      className={
        editEntry
          ? "rounded-control border-l-2 border-accent bg-sunken/40 px-3.5 py-3"
          : undefined
      }
    >
      <form
        ref={formRef}
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit(new FormData(event.currentTarget));
        }}
        className="space-y-4"
        aria-busy={isPending}
      >
        <fieldset disabled={isPending} className="min-w-0 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <Label htmlFor={editEntry ? `edit-date-${editEntry.id}` : "steps-date"}>Date</Label>
                <QuickDates quickInput={editEntry ? undefined : "steps-value"} date={date} today={today} onChange={chooseDate} />
              </div>
              <Input
                id={editEntry ? `edit-date-${editEntry.id}` : "steps-date"}
                name="date"
                type="date"
                value={date}
                max={today}
                onChange={event => chooseDate(event.target.value)}
                required
                className="h-12"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex min-h-11 items-center justify-between gap-2">
                <Label htmlFor={editEntry ? `edit-steps-${editEntry.id}` : "steps-value"}>
                  Steps
                </Label>
                {distancePreview ? (
                  <span className="num text-caption text-tertiary" aria-live="polite">
                    {distancePreview}
                  </span>
                ) : null}
              </div>
              <Input
                id={editEntry ? `edit-steps-${editEntry.id}` : "steps-value"}
                ref={stepsRef}
                name="steps"
                type="number"
                inputMode="numeric"
                step="1"
                min="0"
                max="200000"
                placeholder={String(settings.stepGoal)}
                enterKeyHint="done"
                value={steps}
                onChange={event => updateCount(event.target.value)}
                required
                className="num h-12 text-base font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {[500, 1000, null].map(amount => (
              <button key={amount ?? "goal"} type="button"
                className="num min-h-11 min-w-0 rounded-control border border-rule bg-sunken text-caption font-medium text-secondary hover:text-accent"
                onClick={() => updateCount(String(amount == null ? settings.stepGoal : Math.min(200000, (Number(steps) || 0) + amount)))}>
                {amount == null ? "Daily goal" : "+" + amount.toLocaleString("en-US")}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              variant="primary"
              className={cn("h-12", editEntry ? "w-full sm:w-auto" : "w-full")}
              disabled={isPending}
            >
              {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              {isPending
                ? "Saving…"
                : editEntry
                  ? "Save changes"
                  : existing
                    ? "Update steps"
                    : "Save steps"}
            </Button>
            {editEntry ? (
              <Button
                type="button"
                variant="ghost"
                onClick={onDone}
                className="min-h-11 text-secondary"
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </fieldset>

        {!editEntry && existing && !saved ? (
          <p className="text-caption text-secondary">
            Replaces the saved total of{" "}
            <span className="num font-medium text-primary">
              {(existing.steps ?? 0).toLocaleString()}
            </span>{" "}
            steps for {date}.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-critical">
            {error}
          </p>
        ) : null}
        {saved ? (
          <p role="status" className="text-sm text-accent">
            {saved}
          </p>
        ) : null}
      </form>
    </div>
  );
}
