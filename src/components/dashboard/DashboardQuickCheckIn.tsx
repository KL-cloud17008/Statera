"use client";

import { useState, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { logPainCheckIn, undoQuickPain, type SerializedPainCheckIn } from "@/actions/pain";
import { deleteSupplement, saveRecoveryCheckIn, saveSupplement, undoNewRecovery } from "@/actions/training-journal";
import type { DashboardSupplementItem, DashboardSupplementPreset } from "@/lib/dashboard-brief";
import { cn } from "@/lib/utils";

const PAIN_PRESETS = [
  { label: "0/10 Clear", value: 0 },
  { label: "1/10 Mild", value: 1 },
  { label: "2/10 Steady", value: 2 },
  { label: "3/10 Gate", value: 3 },
] as const;

const RECOVERY_PRESETS = [
  { label: "7h · E3", sleepHours: 7, energy: 3 },
  { label: "7.5h · E4", sleepHours: 7.5, energy: 4 },
  { label: "8h · E5", sleepHours: 8, energy: 5 },
] as const;

export function DashboardQuickCheckIn({
  todayDate,
  todayPain,
  todayRecovery,
  todaySupplements,
  supplementPresets,
}: {
  todayDate: string;
  todayPain: SerializedPainCheckIn | null;
  todayRecovery: {
    energy: number;
    soreness: number;
    sleepHours: number | null;
    notes: string | null;
    revision: string;
  } | null;
  todaySupplements: DashboardSupplementItem[];
  supplementPresets: DashboardSupplementPreset[];
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function confirmSave(message: string, undo: () => Promise<{ error?: string }>) {
    toast.success(message, {
      duration: 6500,
      action: {
        label: "Undo",
        onClick: () => startTransition(async () => {
          try {
            const result = await undo();
            if (result.error) toast.error(result.error);
            else toast.success("Check-in restored");
          } catch {
            toast.error("Could not undo. Check your connection.");
          }
        }),
      },
    });
  }

  function handleQuickPain(score: number) {
    if (busyKey) return;
    setBusyKey(`pain-${score}`);
    startTransition(async () => {
      try {
        const form = new FormData();
        form.set("footPain", String(score));
        form.set("lowerBackPain", String(score));
        const res = await logPainCheckIn(form);
        if (res.error) {
          toast.error(res.error);
          return;
        }
        if (res.revision) confirmSave(`Logged ${score}/10 sole & lower-back check-in`,
          () => undoQuickPain(todayDate, res.revision!, todayPain));
      } catch {
        toast.error("Could not save check-in. Retry in a moment.");
      } finally {
        setBusyKey(null);
      }
    });
  }

  function handleQuickRecovery(sleepHours: number, energy: number) {
    if (busyKey) return;
    setBusyKey(`rec-${sleepHours}-${energy}`);
    startTransition(async () => {
      try {
        const form = new FormData();
        form.set("date", todayDate);
        form.set("energy", String(energy));
        form.set("soreness", String(todayRecovery?.soreness ?? 2));
        form.set("sleepHours", String(sleepHours));
        form.set("notes", todayRecovery?.notes ?? "");
        form.set("revision", todayRecovery?.revision ?? "");
        const res = await saveRecoveryCheckIn(form);
        if (res.error) {
          toast.error(res.error);
          return;
        }
        if (res.revision) confirmSave(`Logged ${sleepHours}h sleep · Energy ${energy}/5`, () => {
          if (!todayRecovery) return undoNewRecovery(todayDate, res.revision!);
          form.set("energy", String(todayRecovery.energy));
          form.set("sleepHours", String(todayRecovery.sleepHours ?? ""));
          form.set("revision", res.revision!);
          return saveRecoveryCheckIn(form);
        });
      } catch {
        toast.error("Could not save recovery check-in.");
      } finally {
        setBusyKey(null);
      }
    });
  }

  function handleToggleSupplement(preset: DashboardSupplementPreset) {
    if (busyKey) return;
    const existing = todaySupplements.find(
      (item) => item.name.trim().toLowerCase() === preset.name.trim().toLowerCase()
    );
    const key = `supp-${preset.name.toLowerCase()}`;
    setBusyKey(key);

    startTransition(async () => {
      try {
        if (existing) {
          const form = new FormData();
          form.set("id", existing.id);
          form.set("revision", existing.revision);
          const res = await deleteSupplement(form);
          if (res.error) {
            toast.error(res.error);
            return;
          }
          confirmSave(`Unchecked ${preset.name}`, () => {
            form.set("date", todayDate);
            form.set("name", existing.name);
            form.set("amount", existing.amount ?? "");
            form.set("time", existing.time ?? "");
            form.set("notes", existing.notes ?? "");
            form.set("revision", "");
            return saveSupplement(form);
          });
        } else {
          const form = new FormData();
          form.set("id", crypto.randomUUID());
          form.set("date", todayDate);
          form.set("name", preset.name);
          form.set("amount", preset.amount ?? "");
          form.set("time", "");
          form.set("notes", "");
          form.set("revision", "");
          const res = await saveSupplement(form);
          if (res.error) {
            toast.error(res.error);
            return;
          }
          if (res.revision) confirmSave(`Checked off ${preset.name}`, () => {
            form.set("revision", res.revision!);
            return deleteSupplement(form);
          });
        }
      } catch {
        toast.error("Could not update supplement log.");
      } finally {
        setBusyKey(null);
      }
    });
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-tertiary">
          1-tap supplements · today
        </p>
        <div
          className="mt-2 flex flex-wrap gap-2"
          role="group"
          aria-label="Daily supplement quick toggles"
        >
          {supplementPresets.map((preset) => {
            const saved = todaySupplements.some(
              (item) => item.name.trim().toLowerCase() === preset.name.trim().toLowerCase()
            );
            const isBusy = busyKey === `supp-${preset.name.toLowerCase()}`;
            const checked = isBusy ? !saved : saved;
            return (
              <button
                key={preset.name}
                type="button"
                aria-pressed={checked}
                disabled={pending || busyKey !== null}
                onClick={() => handleToggleSupplement(preset)}
                className={cn(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-3.5 py-1.5 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60 motion-reduce:transition-none",
                  checked
                    ? "border-emerald-600/30 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-400/15 dark:text-emerald-200"
                    : "border-rule bg-raised text-secondary hover:border-rule-strong hover:bg-sunken hover:text-primary"
                )}
              >
                {isBusy ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : checked ? (
                  <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                ) : null}
                <span>{preset.name}</span>
                {preset.amount ? <span className="num text-[11px] opacity-75">{preset.amount}</span> : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3.5 border-t border-rule pt-3.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-tertiary">
            Quick comfort log (sole &amp; back)
          </p>
          <div
            className="mt-2 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap"
            role="group"
            aria-label="Quick comfort check-in"
          >
            {PAIN_PRESETS.map((preset) => {
              const active =
                busyKey?.startsWith("pain-") ? busyKey === `pain-${preset.value}` :
                todayPain != null &&
                todayPain.footPain === preset.value &&
                todayPain.lowerBackPain === preset.value;
              const isBusy = busyKey === `pain-${preset.value}`;
              return (
                <button
                  key={preset.value}
                  type="button"
                  aria-pressed={active}
                  disabled={pending || busyKey !== null}
                  onClick={() => handleQuickPain(preset.value)}
                  className={cn(
                    "num inline-flex min-h-11 items-center justify-center gap-1 rounded-control border px-3 py-1.5 text-caption transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60 motion-reduce:transition-none",
                    active
                      ? preset.value >= 3
                        ? "border-amber-600/35 bg-amber-500/12 font-semibold text-amber-900 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-200"
                        : "border-accent-line bg-accent-subtle font-semibold text-accent"
                      : "border-rule bg-raised text-secondary hover:border-rule-strong hover:bg-sunken hover:text-primary"
                  )}
                >
                  {isBusy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-tertiary">
            Quick sleep &amp; energy
          </p>
          <div
            className="mt-2 grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap"
            role="group"
            aria-label="Quick sleep and energy check-in"
          >
            {RECOVERY_PRESETS.map((preset) => {
              const active =
                busyKey?.startsWith("rec-") ? busyKey === `rec-${preset.sleepHours}-${preset.energy}` :
                todayRecovery != null &&
                todayRecovery.energy === preset.energy &&
                todayRecovery.sleepHours === preset.sleepHours;
              const isBusy = busyKey === `rec-${preset.sleepHours}-${preset.energy}`;
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={active}
                  disabled={pending || busyKey !== null}
                  onClick={() => handleQuickRecovery(preset.sleepHours, preset.energy)}
                  className={cn(
                    "num inline-flex min-h-11 items-center justify-center gap-1 rounded-control border px-3 py-1.5 text-caption transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60 motion-reduce:transition-none",
                    active
                      ? "border-accent-line bg-accent-subtle font-semibold text-accent"
                      : "border-rule bg-raised text-secondary hover:border-rule-strong hover:bg-sunken hover:text-primary"
                  )}
                >
                  {isBusy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
