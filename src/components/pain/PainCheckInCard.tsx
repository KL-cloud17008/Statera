"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { logPainCheckIn, type SerializedPainCheckIn } from "@/actions/pain";
import { BACK_PAIN_STOP_RULE, LOWER_B_BACK_PAIN_READINESS_NOTE } from "@/lib/default-workout-plan";
import { getTodayDateString } from "@/lib/dates";
import { getPainGuidance } from "@/lib/movement-guidance";
import { cn } from "@/lib/utils";

const PAIN_VALUES = Array.from({ length: 11 }, (_, value) => value);

const BACK_RED_FLAG = BACK_PAIN_STOP_RULE;

function footGuidance(footPain: number) { return getPainGuidance(footPain).text; }

function backGuidance(backPain: number) {
  if (backPain >= 5) {
    return `Stop movements that provoke symptoms. ${LOWER_B_BACK_PAIN_READINESS_NOTE}`;
  }
  if (backPain >= 3) {
    return LOWER_B_BACK_PAIN_READINESS_NOTE;
  }
  return getPainGuidance(backPain).text;
}

function formatCheckInDate(dateString: string) {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function PainCheckInCard({
  latest,
  timezone,
  className,
}: {
  latest: SerializedPainCheckIn | null;
  timezone?: string;
  className?: string;
}) {
  const router = useRouter();
  const today = getTodayDateString(timezone);
  const loggedToday = latest?.date === today;
  const [footValue, setFootValue] = useState<number | null>(loggedToday ? latest.footPain : null);
  const [backValue, setBackValue] = useState<number | null>(
    loggedToday ? (latest.lowerBackPain ?? null) : null
  );
  const [isPending, startTransition] = useTransition();

  function save(nextFoot: number, nextBack: number | null) {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("footPain", String(nextFoot));
      if (nextBack != null) {
        formData.set("lowerBackPain", String(nextBack));
      }

      let result;
      try { result = await logPainCheckIn(formData); } catch { result = { error: "Could not save. Tap your score to retry." }; }
      if (result.error) {
        toast.error(result.error);
        setFootValue(loggedToday ? latest.footPain : null);
        setBackValue(loggedToday ? latest.lowerBackPain : null);
        return;
      }

      router.refresh();
    });
  }

  function handleFootTap(value: number) {
    setFootValue(value);
    save(value, backValue);
  }

  function handleBackTap(value: number) {
    if (footValue == null) {
      return;
    }
    setBackValue(value);
    save(footValue, value);
  }

  return (
    <section
      aria-label="Daily pain check-in"
      className={cn(
        "min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6",
        className
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule pb-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-body font-semibold text-primary">Pain check-in</h2>
            {loggedToday ? (
              <span className="num inline-flex items-center rounded-pill border border-emerald-600/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200">
                Logged today
              </span>
            ) : (
              <span className="inline-flex items-center rounded-pill border border-rule bg-sunken px-2 py-0.5 text-[11px] font-medium text-tertiary">
                Not logged today
              </span>
            )}
          </div>
          <p className="mt-1 text-caption text-secondary">
            Feet / soles and lower back, 0–10. One tap logs today.
          </p>
        </div>
        {isPending ? <Loader2 className="size-4 shrink-0 animate-spin text-tertiary" aria-label="Saving" /> : null}
      </div>

      <div className="mt-4 space-y-4">
        <div className="rounded-control border border-rule bg-sunken/40 p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-caption font-semibold text-primary">Feet / soles</p>
            <span className={cn("num text-caption font-medium", footValue != null && footValue >= 3 ? "text-amber-900 dark:text-amber-300" : "text-tertiary")}>
              {footValue != null ? `${footValue} / 10` : "Select 0–10"}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Foot pain 0 to 10">
            {PAIN_VALUES.map((value) => (
              <PainChip
                key={value}
                value={value}
                selected={footValue === value}
                disabled={isPending}
                onSelect={handleFootTap}
                ariaLabel={`Log foot pain ${value} of 10`}
              />
            ))}
          </div>

          {footValue != null ? (
            <p
              className={cn(
                "mt-2.5 text-caption leading-relaxed",
                footValue >= 3
                  ? "rounded-control border border-amber-600/30 bg-amber-500/10 px-2.5 py-2 font-medium text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200"
                  : "text-secondary"
              )}
            >
              {footGuidance(footValue)}
            </p>
          ) : null}
        </div>

        <div className="rounded-control border border-rule bg-sunken/40 p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-caption font-semibold text-primary">Lower back</p>
            <span className={cn("num text-caption font-medium", backValue != null && backValue >= 3 ? "text-amber-900 dark:text-amber-300" : "text-tertiary")}>
              {backValue != null ? `${backValue} / 10` : footValue == null ? "Log feet first" : "Select 0–10"}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Lower-back pain 0 to 10">
            {PAIN_VALUES.map((value) => (
              <PainChip
                key={value}
                value={value}
                selected={backValue === value}
                disabled={isPending || footValue == null}
                onSelect={handleBackTap}
                ariaLabel={`Log lower-back pain ${value} of 10`}
              />
            ))}
          </div>
          {footValue == null ? (
            <p className="mt-2 text-caption text-tertiary">Log feet first, then lower back.</p>
          ) : null}

          {backValue != null ? (
            <div className="mt-2.5 space-y-1.5">
              <p
                className={cn(
                  "text-caption leading-relaxed",
                  backValue >= 3
                    ? "rounded-control border border-amber-600/30 bg-amber-500/10 px-2.5 py-2 font-medium text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200"
                    : "text-secondary"
                )}
              >
                {backGuidance(backValue)}
              </p>
              {backValue >= 3 ? (
                <p className="text-caption text-secondary">{BACK_RED_FLAG}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <p
        className={cn(
          "mt-4 border-t border-rule pt-3 text-caption",
          latest && !loggedToday ? "font-medium text-primary" : "text-tertiary"
        )}
      >
        {latest
          ? `Last logged ${formatCheckInDate(latest.date)}${loggedToday ? " (today)" : ""} — feet ${latest.footPain}/10${
              latest.lowerBackPain != null ? `, lower back ${latest.lowerBackPain}/10` : ""
            }${!loggedToday ? ". No check-in yet today." : ""}`
          : "No pain check-in logged yet."}
      </p>
    </section>
  );
}

function PainChip({
  value,
  selected,
  disabled,
  onSelect,
  ariaLabel,
}: {
  value: number;
  selected: boolean;
  disabled: boolean;
  onSelect: (value: number) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onSelect(value)}
      className={cn(
        /* Centred by the flex box, so `.num` supplies figure style only. */
        "num flex size-touch items-center justify-center rounded-control border text-row font-medium",
        "transition-colors duration-(--duration-fast) ease-(--ease-out) motion-reduce:transition-none",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "disabled:cursor-not-allowed disabled:opacity-45",
        selected
          ? "border-transparent bg-ink text-on-ink"
          /* Control edge, not a rule: --rule reads 1.30:1 here and fails the
             3:1 the boundary needs. */
          : "border-control-border bg-raised text-secondary hover:bg-row-hover hover:text-primary"
      )}
    >
      {value}
    </button>
  );
}
