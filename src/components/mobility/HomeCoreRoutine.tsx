"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Loader2 } from "lucide-react";
import { logHomeCore } from "@/actions/home-core";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/ui/ledger";
import { MobilityChecklist } from "@/components/mobility/MobilityChecklist";
import {
  getHomeCoreBlock, HOME_CORE_PROGRESSION, HOME_CORE_SCHEDULE,
  HOME_CORE_SAFETY, HOME_CORE_SOURCES, HOME_CORE_VIDEO_REFERENCES,
  type HomeCoreDose, type HomeCoreWeek,
} from "@/lib/home-core";
import { cn } from "@/lib/utils";

export function HomeCoreRoutine({ week }: { week: HomeCoreWeek }) {
  const router = useRouter();
  const [dose, setDose] = useState<HomeCoreDose>(week.todayDose ?? "intro");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const saving = useRef(false);
  const completed = week.completedToday || saved;
  const count = week.completedDates.length + (saved && !week.completedToday ? 1 : 0);
  const block = getHomeCoreBlock(dose);
  const weeklyTarget = 3;
  const weeklyProgress = Math.min(100, Math.round((count / weeklyTarget) * 100));

  function markComplete() {
    if (saving.current || completed) return;
    saving.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const data = new FormData();
        data.set("dose", dose);
        const result = await logHomeCore(data);
        if (result.error) { setError(result.error); return; }
        setSaved(true);
        router.refresh();
      } catch {
        setError("Core completion was not confirmed. Your routine is still here; retry to save it.");
      } finally { saving.current = false; }
    });
  }

  return (
    <Section
      id="home-core"
      title="Home core"
      tone="movement"
      className="scroll-mt-24"
      action={
        completed ? (
          <span className="inline-flex items-center rounded-pill border border-emerald-600/25 bg-emerald-500/10 px-2.5 py-0.5 text-caption font-medium text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200">
            Logged today
          </span>
        ) : (
          <span className="inline-flex items-center rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption font-medium text-secondary">
            Optional
          </span>
        )
      }
    >
      {/* Elevated Routine Overview Card */}
      <div className="rounded-panel border border-rule bg-raised p-5 sm:p-6">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="num inline-flex items-center gap-1 rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-label text-secondary">
                <Clock className="size-3 text-tertiary" aria-hidden />
                {block.duration}
              </span>
              <span className="inline-flex items-center rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-label text-secondary">
                No equipment
              </span>
              <span className="num inline-flex items-center rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-label text-secondary">
                {block.exercises.length} drills
              </span>
            </div>

            <p className="mt-2.5 text-body font-semibold text-primary">{HOME_CORE_SCHEDULE}</p>
            <p className="mt-1 max-w-2xl text-row text-secondary">
              Use this if you miss a gym abs slot on Tuesday, Thursday or Saturday. Start with one set of each movement, then build to two after two comfortable sessions.
            </p>
            <p className="num mt-2 text-caption text-tertiary whitespace-normal">
              {count} {count === 1 ? "session" : "sessions"} logged this calendar week · {block.duration} · No equipment
            </p>
          </div>

          <Button
            type="button"
            variant={completed ? "secondary" : "primary"}
            size="lg"
            onClick={markComplete}
            disabled={pending || completed}
            className={cn(
              "w-full min-h-12 lg:w-auto lg:self-start",
              completed &&
                "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
            )}
          >
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
            {completed ? "Core logged today" : pending ? "Saving core..." : "Mark core complete"}
          </Button>
        </div>

        {error ? (
          <p role="alert" className="mt-3 rounded-control border border-ember-line bg-ember-surface px-3 py-2.5 text-row text-ember">
            {error}
          </p>
        ) : null}
        {completed ? (
          <p role="status" className="mt-3 rounded-control border border-emerald-600/25 bg-emerald-500/10 px-3 py-2 text-caption font-medium text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200">
            Today’s home core completion is saved.
          </p>
        ) : null}

        {/* Weekly core rhythm bar */}
        <div className="mt-5 border-t border-rule pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-caption font-medium text-secondary">
              Weekly core progress ({count}/{weeklyTarget} optional slots)
            </span>
            <span className="num inline-flex items-center rounded-pill border border-accent-line bg-accent-subtle px-2.5 py-0.5 text-caption font-medium text-accent">
              {weeklyProgress}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Weekly home core sessions"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={weeklyProgress}
            className="mt-2 h-2 overflow-hidden rounded-pill bg-sunken"
          >
            <div
              className="h-full rounded-pill bg-accent transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${weeklyProgress}%` }}
            />
          </div>
        </div>

        {/* Timing guidance */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 rounded-control border border-rule bg-sunken p-3.5">
            <p className="text-label text-tertiary">Best time</p>
            <p className="mt-1 text-row text-secondary">
              After the gym or later at home, while you can still move with control.
            </p>
          </div>
          <div className="min-w-0 rounded-control border border-rule bg-sunken p-3.5">
            <p className="text-label text-tertiary">Before the gym</p>
            <p className="mt-1 text-row text-secondary">
              Use one easy set at effort 3–4/10. Finish fresh enough to brace during your lifts.
            </p>
          </div>
        </div>

        {/* Volume toggle */}
        <div className="mt-4 flex flex-col gap-2 border-t border-rule pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div role="group" aria-label="Core routine volume" className="flex flex-wrap gap-2">
            {([{ value: "intro", label: "Start: 1 set" }, { value: "full", label: "Build: 2 sets" }] as const).map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={dose === option.value}
                disabled={pending}
                onClick={() => setDose(option.value)}
                className={cn(
                  "min-h-12 rounded-control border px-4 py-2 text-row font-medium transition-colors duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none",
                  dose === option.value
                    ? "border-ink bg-ink text-on-ink"
                    : "border-control-border bg-sunken text-secondary hover:text-primary"
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="text-caption text-tertiary">
            Rest 45–60s between sets; 20–30s between sides. Keep clean reps in reserve.
          </p>
        </div>
      </div>

      <div className="mt-5">
        <MobilityChecklist key={dose} blocks={[block]} title="Beginner core routine" />
      </div>

      <div className="mt-5 space-y-3">
        <details className="rounded-panel border border-rule bg-raised px-4 py-1 sm:px-5">
          <summary className="flex min-h-12 cursor-pointer items-center text-row font-medium text-primary focus-visible:outline-2 focus-visible:outline-accent">
            Progression &amp; comfort
          </summary>
          <ul className="my-3 space-y-2 text-row text-secondary">
            {HOME_CORE_PROGRESSION.map((item) => (
              <li key={item} className="grid grid-cols-[0.45rem_minmax(0,1fr)] gap-2">
                <span aria-hidden className="mt-[0.65em] size-1 rounded-pill bg-accent" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-rule py-3 text-caption text-tertiary">
            {HOME_CORE_SAFETY} Use the easier variation in each movement’s details when needed. If floor transfers are uncomfortable, skip floor exercises; the wall side-plank option may suit you if foot and shoulder comfort allow.
          </p>
        </details>

        <details className="rounded-panel border border-rule bg-raised px-4 py-1 sm:px-5">
          <summary className="flex min-h-12 cursor-pointer items-center text-row font-medium text-primary focus-visible:outline-2 focus-visible:outline-accent">
            Video references &amp; exercise guidance
          </summary>
          <p className="mt-2 text-caption text-tertiary">
            Use the doses, rest and easier variations above when watching your saved videos.
          </p>
          <ul className="mt-2 space-y-1">
            {HOME_CORE_VIDEO_REFERENCES.map((video) => (
              <li key={video.href}>
                <a
                  className="inline-flex min-h-12 items-center text-row text-primary underline underline-offset-4"
                  href={video.href}
                  target="_blank"
                  rel="noreferrer"
                >
                  {video.author} — {video.title}
                </a>
              </li>
            ))}
          </ul>
          <ul className="mt-3 space-y-1 border-t border-rule py-2">
            {HOME_CORE_SOURCES.map((source) => (
              <li key={source.href}>
                <a
                  className="inline-flex min-h-12 items-center text-caption text-secondary underline underline-offset-4"
                  href={source.href}
                  target="_blank"
                  rel="noreferrer"
                >
                  {source.title}
                </a>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </Section>
  );
}
