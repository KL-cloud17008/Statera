"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QuickDates } from "@/components/ui/QuickDates";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addWeightEntry, updateWeightEntry } from "@/actions/weight";
import type { SerializedWeightEntry } from "@/lib/weight";
import { getTodayDateString } from "@/lib/dates";
import { formatBodyweight, formatBodyweightConversion } from "@/lib/units";
import { cn } from "@/lib/utils";

type WeightStatus = SerializedWeightEntry["status"];

const STATUS_OPTIONS: ReadonlyArray<{ value: WeightStatus; label: string }> = [
  { value: "NORMAL", label: "Normal" },
  { value: "FASTING", label: "Fasting" },
  { value: "BASELINE", label: "Baseline" },
];

const MIN_WEIGHT = 50;
const MAX_WEIGHT = 999;

function clampWeight(value: number): number {
  const clamped = Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, value));
  return Math.round(clamped * 10) / 10;
}

type Props = {
  editEntry?: SerializedWeightEntry;
  onDone?: () => void;
  timezone?: string;
  lastWeight?: number | null;
  lastEntryDate?: string | null;
};

export function WeightEntryForm({
  editEntry,
  onDone,
  timezone,
  lastWeight,
  lastEntryDate,
}: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const fieldId = useId();
  const savingRef = useRef(false);
  const requestIdRef = useRef<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(!!editEntry?.bodyFatPercent || !!editEntry?.notes);
  const [status, setStatus] = useState<WeightStatus>(editEntry?.status ?? "NORMAL");

  const today = getTodayDateString(timezone);
  const displayedWeight = editEntry?.weight != null ? editEntry.weight.toFixed(1) : "";
  const [weightValue, setWeightValue] = useState(displayedWeight);
  const bodyweightConversion = formatBodyweightConversion(weightValue);
  const weightInputId = editEntry ? `${fieldId}-value` : "weight-quick-input";

  const [date, setDate] = useState(editEntry?.date ?? today);
  function chooseDate(value: string) {
    setDate(value);
    setSaved(null);
    setError(null);
  }

  function handleStep(delta: number) {
    const parsed = Number.parseFloat(weightValue);
    const seed = Number.isFinite(parsed)
      ? parsed
      : lastWeight != null && Number.isFinite(lastWeight)
        ? lastWeight
        : null;

    if (seed == null) {
      return;
    }

    const next = clampWeight(seed + delta);
    setWeightValue(next.toFixed(1));
    setSaved(null);
    setError(null);
  }

  function handlePrefillLast() {
    if (lastWeight == null || !Number.isFinite(lastWeight)) {
      return;
    }

    setWeightValue(clampWeight(lastWeight).toFixed(1));
    setSaved(null);
    setError(null);
  }

  async function handleSubmit(formData: FormData) {
    if (savingRef.current) return;
    savingRef.current = true;
    formData.set("status", status);
    setError(null);
    setSaved(null);
    setIsPending(true);
    try {
      const action = editEntry ? updateWeightEntry : addWeightEntry;
      if (editEntry) {
        formData.set("id", editEntry.id);
      } else {
        requestIdRef.current ??= crypto.randomUUID();
        formData.set("requestId", requestIdRef.current);
      }
      const result = await action(formData);
      if (result?.error) {
        setError(result.error);
      } else {
        const message = `${formatBodyweightConversion(String(formData.get("weight")))} saved`;
        setSaved(message);
        toast.success(message);
        requestIdRef.current = null;
        if (!editEntry) {
          formRef.current?.reset();
          setStatus("NORMAL");
          setDate(today);
          setShowMore(false);
          setWeightValue("");
        }
        onDone?.();
      }
    } catch {
      setError(
        "Save could not be confirmed. Your weigh-in is still here; check your connection and retry."
      );
    } finally {
      setIsPending(false);
      savingRef.current = false;
    }
  }

  const canStep =
    Number.isFinite(Number.parseFloat(weightValue)) ||
    (lastWeight != null && Number.isFinite(lastWeight));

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
          <div className={cn("grid gap-4", editEntry ? "sm:grid-cols-2" : "grid-cols-1")}>
            <div className="space-y-1.5">
              <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
                <Label htmlFor={weightInputId}>Weight (lb)</Label>
                {!editEntry && !weightValue.trim() && lastWeight != null ? (
                  <button
                    type="button"
                    onClick={handlePrefillLast}
                    title={lastEntryDate ? `Prefill from ${lastEntryDate}` : undefined}
                    className="inline-flex min-h-11 -my-1.5 items-center rounded-control px-2 text-caption font-medium text-accent transition-colors hover:bg-accent-subtle"
                  >
                    Prefill last ({formatBodyweight(lastWeight)})
                  </button>
                ) : null}
              </div>
              <div>
                <Input
                  id={weightInputId}
                  name="weight"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min={MIN_WEIGHT}
                  max={MAX_WEIGHT}
                  value={weightValue}
                  onChange={(event) => {
                    setWeightValue(event.target.value);
                    setSaved(null);
                  }}
                  placeholder={lastWeight != null ? lastWeight.toFixed(1) : "180.0"}
                  required
                  className="num h-12 min-w-0 flex-1 text-center text-lg font-medium"
                />
                <div className="mt-1.5 grid grid-cols-4 gap-1">
                  {[-0.5, -0.2, 0.2, 0.5].map(step => (
                    <button key={step} type="button" onClick={() => handleStep(step)}
                      disabled={!canStep}
                      aria-label={`${step < 0 ? "Decrease" : "Increase"} weight by ${Math.abs(step)} lb`}
                      className="num min-h-11 min-w-0 rounded-control border border-rule bg-sunken text-row font-medium hover:border-accent disabled:opacity-45">
                      {step < 0 ? "−" : "+"}{Math.abs(step)}
                    </button>
                  ))}
                </div>
              </div>
              <p className="min-h-5 text-caption text-tertiary" aria-live="polite">
                {bodyweightConversion || "\u00A0"}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
                <Label htmlFor={`${fieldId}-date`}>Date</Label>
                <QuickDates quickInput={editEntry ? undefined : weightInputId} date={date} today={today} onChange={chooseDate} />
              </div>
              <Input
                id={`${fieldId}-date`}
                name="date"
                type="date"
                max={today}
                value={date}
                onChange={event => chooseDate(event.target.value)}
                required
                className="h-12"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <span id={`${fieldId}-status-label`} className="block text-sm font-medium text-primary">
              Status
            </span>
            <div
              role="group"
              aria-labelledby={`${fieldId}-status-label`}
              className="grid grid-cols-3 gap-1 rounded-control border border-rule bg-sunken p-1"
            >
              {STATUS_OPTIONS.map((option) => {
                const active = status === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatus(option.value)}
                    className={cn(
                      "min-h-11 rounded-control px-2 text-row font-medium transition-colors",
                      active
                        ? "bg-ink text-on-ink"
                        : "text-secondary hover:bg-row-hover hover:text-primary"
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {!editEntry ? (
            <button
              type="button"
              onClick={() => setShowMore(!showMore)}
              aria-expanded={showMore}
              className="flex min-h-11 items-center gap-2 text-sm text-secondary transition-colors hover:text-primary"
            >
              {showMore ? (
                <ChevronUp className="size-4" />
              ) : (
                <ChevronDown className="size-4" />
              )}
              {showMore ? "Hide optional details" : "Add body fat or notes"}
            </button>
          ) : null}

          {showMore || editEntry ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-bf`}>Body fat (%)</Label>
                <Input
                  id={`${fieldId}-bf`}
                  name="bodyFatPercent"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="1"
                  max="70"
                  defaultValue={editEntry?.bodyFatPercent ?? ""}
                  placeholder="Optional"
                  className="h-12"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-notes`}>Notes</Label>
                <Textarea
                  id={`${fieldId}-notes`}
                  name="notes"
                  rows={1}
                  maxLength={2000}
                  defaultValue={editEntry?.notes ?? ""}
                  placeholder="Optional"
                  className="min-h-12 resize-none"
                />
              </div>
            </div>
          ) : null}

          <div className={cn("flex flex-wrap items-center gap-2", !editEntry && "pt-1")}>
            <Button
              type="submit"
              variant="primary"
              className={cn("h-12", editEntry ? "w-full sm:w-auto" : "w-full")}
              disabled={isPending}
            >
              {isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              {isPending ? "Saving…" : editEntry ? "Save changes" : "Save weight"}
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
