"use client";

import type { ReactNode } from "react";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownRight, ArrowRight, CheckCircle2, Clock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { logMobility } from "@/actions/mobility";
import type { SerializedPainCheckIn } from "@/actions/pain";
import { PainCheckInCard } from "@/components/pain/PainCheckInCard";
import { MobilityChecklist } from "./MobilityChecklist";
import { HomeCoreRoutine } from "./HomeCoreRoutine";
import { MobilityConsistencyStrip } from "./MobilityConsistencyStrip";
import {
  computeMobilityConsistency,
  type SerializedMobilityLog,
} from "./mobility-history";
import type { HomeCoreWeek } from "@/lib/home-core";
import {
  BACK_CARE_DECOMPRESSION,
  getRequiredLaterRecoveryBlocks,
  getRequiredLaterRecoveryTitle,
  getMobilityProgram,
  getRecoverySessionBlocks,
  RIGHT_SOLE_PACE_RULE,
  RIGHT_SOLE_STOP_RULE,
  UNDO_SITTING,
  type RecoveryMode,
} from "@/lib/mobility";
import { Button } from "@/components/ui/button";
import { Notice, PageTitle, Section } from "@/components/ui/ledger";
import { getPainGuidance, initialRecoveryMode } from "@/lib/movement-guidance";
import { cn } from "@/lib/utils";

export function MobilityPageClient({
  dayOfWeek,
  dayLabel,
  sessionName = null,
  isResumedSession = false,
  completedTypes,
  recentHistory = [],
  todayDate,
  painCheckIn = null,
  todayFootPain = null,
  timezone,
  homeCoreWeek = null,
}: {
  /**
   * The mobility program index, already resolved from the active or next
   * session by the server. It is deliberately NOT the calendar weekday.
   */
  dayOfWeek: number;
  /** Today's actual weekday, for display only. */
  dayLabel?: string;
  /** The session this protocol belongs to, when one is active or programmed. */
  sessionName?: string | null;
  isResumedSession?: boolean;
  completedTypes: string[];
  recentHistory?: SerializedMobilityLog[];
  todayDate?: string;
  painCheckIn?: SerializedPainCheckIn | null;
  todayFootPain?: number | null;
  timezone?: string;
  homeCoreWeek?: HomeCoreWeek | null;
}) {
  const router = useRouter();
  const [pendingType, setPendingType] = useState<string | null>(null);
  const [recoveryMode, setRecoveryMode] = useState<RecoveryMode>(initialRecoveryMode(todayFootPain));
  const [isPending, startTransition] = useTransition();

  const program = getMobilityProgram(dayOfWeek, sessionName);
  const showLaterRecovery = program.logType === "PRE_WORKOUT";
  const laterRecoveryCompleted = completedTypes.includes("POST_WORKOUT");
  const undoBlocks = [UNDO_SITTING];
  const sessionBlocks =
    program.logType === "POST_WORKOUT"
      ? getRecoverySessionBlocks(program.dayOfWeek, recoveryMode)
      : program.blocks;
  const laterRecoveryBlocks = getRequiredLaterRecoveryBlocks(recoveryMode, program.dayOfWeek);
  const laterRecoveryTitle = getRequiredLaterRecoveryTitle(recoveryMode, program.dayOfWeek);
  const painGuidance = getPainGuidance(todayFootPain);
  const symptomNote = painGuidance.attention ? painGuidance.text : undefined;

  const sessionCompleted = completedTypes.includes(program.logType);
  const undoCount = completedTypes.filter((type) => type === "UNDO_SITTING").length;
  const backCareCount = completedTypes.filter((type) => type === "BACK_CARE").length;
  const homeCoreWeekCount = homeCoreWeek?.completedDates.length ?? 0;

  const hasSessionBlocks = sessionBlocks.length > 0;
  const totalScheduledSlots = (hasSessionBlocks ? 1 : 0) + (showLaterRecovery ? 1 : 0);
  const completedScheduledSlots =
    (hasSessionBlocks && sessionCompleted ? 1 : 0) +
    (showLaterRecovery && laterRecoveryCompleted ? 1 : 0);
  const todayCompletionPercent =
    totalScheduledSlots > 0
      ? Math.round((completedScheduledSlots / totalScheduledSlots) * 100)
      : completedTypes.length > 0
        ? 100
        : 0;
  const allScheduledDone =
    totalScheduledSlots > 0 && completedScheduledSlots === totalScheduledSlots;

  const sessionDrillCount = sessionBlocks.reduce(
    (sum, block) => sum + block.exercises.length,
    0
  );
  const laterRecoveryDrillCount = showLaterRecovery
    ? laterRecoveryBlocks.reduce((sum, block) => sum + block.exercises.length, 0)
    : 0;

  const consistency = useMemo(() => {
    if (!todayDate) return null;
    return computeMobilityConsistency(recentHistory, todayDate, 14);
  }, [recentHistory, todayDate]);

  function handleLogCompletion(type: string, version = program.sessionTitle) {
    setPendingType(type);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("type", type);
      formData.set("version", version);
      let result;
      try { result = await logMobility(formData); } catch {
        toast.error("Could not save. Your routine is still here; try again.");
        setPendingType(null);
        return;
      }
      if (result.error) {
        toast.error(result.error);
        setPendingType(null);
        return;
      }

      toast.success(
        type === "PRE_WORKOUT"
          ? "Mobility primer logged"
          : type === "POST_WORKOUT"
            ? "Recovery mobility logged"
            : type === "BACK_CARE"
              ? "Back care logged"
              : "Undo-sitting logged"
      );
      setPendingType(null);
      router.refresh();
    });
  }

  const heroStatusBadge = allScheduledDone
    ? {
        label: "All scheduled done",
        className:
          "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200",
      }
    : completedScheduledSlots > 0
      ? {
          label: `${completedScheduledSlots} of ${totalScheduledSlots} logged`,
          className: "border-accent-line bg-accent-subtle text-accent",
        }
      : totalScheduledSlots === 0
        ? {
            label: "Rest day",
            className: "border-rule bg-sunken text-secondary",
          }
        : {
            label: "Ready to start",
            className: "border-rule bg-sunken text-secondary",
          };

  return (
    <>
      {/* The title names the real weekday and the session the protocol serves.
          program.dayName is the weekday the program was authored for, which is
          not the same thing once training days move or a session is resumed. */}
      <PageTitle
        eyebrow={dayLabel ?? program.dayName}
        title="Mobility"
        lead="Preparation, recovery and home core strength."
        action={
          <Link
            href="/flexibility-balance"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-rule bg-raised px-3.5 py-2 text-caption font-medium text-secondary transition-colors hover:border-rule-strong hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Standards &amp; guide
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        }
      />

      {symptomNote ? <Notice tone="ember" className="mt-4">{symptomNote}</Notice> : null}

      {isResumedSession && sessionName ? (
        <Notice className="mt-4">
          Showing the mobility protocol for the open session you are resuming
          ({sessionName}), not for today&apos;s calendar day.
        </Notice>
      ) : null}

      {/* Editorial Hero Summary Card (Asymmetric 7 + 5 matching /weight) */}
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-12">
        {/* Left: Primary Editorial Summary */}
        <section
          aria-label="Today's mobility overview"
          className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-caption font-medium text-tertiary">
                Today&apos;s protocol
              </span>
              <span className="num inline-flex items-center gap-1 rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption font-medium text-secondary">
                <Clock className="size-3 text-tertiary" aria-hidden />
                {program.totalDuration}
              </span>
            </div>

            <span
              className={cn(
                "num inline-flex items-center rounded-pill border px-3 py-0.5 text-caption font-medium",
                heroStatusBadge.className
              )}
            >
              {heroStatusBadge.label}
            </span>
          </div>

          <div className="mt-3 min-w-0">
            <h2 className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
              {program.sessionTitle}
            </h2>
            <p className="mt-1.5 text-row text-secondary">
              {program.logType === "POST_WORKOUT" && recoveryMode === "footFlare"
                ? "Foot comfort routine puts seated ankle motion, calf mobility, supported balance, quiet foot pressure, and supported breathing first."
                : program.adaptationNote}
            </p>
          </div>

          {/* 3-Stat Strip */}
          <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-caption font-medium text-tertiary">Weekly consistency</dt>
              <dd className="num mt-1 text-xl font-semibold tracking-tight text-primary">
                {consistency
                  ? `${consistency.activeDays7d} / 7 days`
                  : sessionCompleted
                    ? "1 / 7 days"
                    : "0 / 7 days"}
              </dd>
              <dd className="num mt-0.5 text-caption text-tertiary whitespace-normal">
                {consistency
                  ? `${consistency.sessions14d} logged in 14d`
                  : "Active days this week"}
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-caption font-medium text-tertiary">Active streak</dt>
              <dd className="num mt-1 text-xl font-semibold tracking-tight text-accent">
                {consistency
                  ? `${consistency.streakDays} ${consistency.streakDays === 1 ? "day" : "days"}`
                  : sessionCompleted
                    ? "1 day"
                    : "0 days"}
              </dd>
              <dd className="mt-0.5 text-caption text-tertiary">
                {consistency && consistency.streakDays > 0
                  ? "Consecutive active days"
                  : "Log a block to build streak"}
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-caption font-medium text-tertiary">Scheduled drills</dt>
              <dd className="num mt-1 text-xl font-semibold tracking-tight text-primary">
                {sessionDrillCount + laterRecoveryDrillCount}
              </dd>
              <dd className="num mt-0.5 text-caption text-tertiary whitespace-normal">
                {showLaterRecovery
                  ? `${sessionDrillCount} primer · ${laterRecoveryDrillCount} recovery`
                  : hasSessionBlocks
                    ? `${sessionDrillCount} recovery drills`
                    : "Rest day — optional relief"}
              </dd>
            </div>
          </dl>

          {/* Completion Progress Module */}
          <div className="mt-5 border-t border-rule pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="text-row font-medium text-primary">
                  Today&apos;s completion
                </span>
                <span className="num text-caption text-secondary whitespace-normal">
                  {totalScheduledSlots > 0
                    ? `${completedScheduledSlots} of ${totalScheduledSlots} scheduled blocks logged`
                    : completedTypes.length > 0
                      ? `${completedTypes.length} optional block logged`
                      : "Rest day — optional back care & desk resets available"}
                </span>
              </div>
              <span
                className={cn(
                  "num inline-flex items-center rounded-pill border px-2.5 py-0.5 text-caption font-medium",
                  allScheduledDone
                    ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                    : "border-accent-line bg-accent-subtle text-accent"
                )}
              >
                {todayCompletionPercent}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-label="Today's mobility completion"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={todayCompletionPercent}
              className="mt-2.5 h-2 overflow-hidden rounded-pill bg-sunken"
            >
              <div
                className={cn(
                  "h-full rounded-pill transition-[width] duration-300 motion-reduce:transition-none",
                  allScheduledDone
                    ? "bg-emerald-600 dark:bg-emerald-400"
                    : "bg-accent"
                )}
                style={{ width: `${todayCompletionPercent}%` }}
              />
            </div>
          </div>
        </section>

        {/* Right: 2-Column Status Bento + Primary Action */}
        <section
          aria-label="Quick status and actions"
          className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5"
        >
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-3">
            <h2 className="text-body font-semibold tracking-normal text-primary">
              Daily checklist
            </h2>
            <span className="num text-caption text-tertiary">
              {totalScheduledSlots > 0
                ? `${completedScheduledSlots}/${totalScheduledSlots} scheduled`
                : "Rest day"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex min-w-0 flex-col justify-between gap-1.5 rounded-control border border-rule bg-sunken p-3.5">
              <span className="text-caption font-medium text-tertiary">
                {program.logType === "PRE_WORKOUT" ? "Primer" : "Session"}
              </span>
              <div className="min-w-0">
                <p
                  className={cn(
                    "text-base font-semibold leading-tight tracking-tight",
                    sessionCompleted
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-primary"
                  )}
                >
                  {hasSessionBlocks ? (sessionCompleted ? "Logged" : "Open") : "Rest"}
                </p>
                <p className="num mt-0.5 text-caption text-tertiary whitespace-normal">
                  {program.totalDuration}
                </p>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-1.5 rounded-control border border-rule bg-sunken p-3.5">
              <span className="text-caption font-medium text-tertiary">Later recovery</span>
              <div className="min-w-0">
                <p
                  className={cn(
                    "text-base font-semibold leading-tight tracking-tight",
                    laterRecoveryCompleted
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-primary"
                  )}
                >
                  {showLaterRecovery
                    ? laterRecoveryCompleted
                      ? "Logged"
                      : "Scheduled"
                    : "Rest day"}
                </p>
                <p className="mt-0.5 text-caption text-tertiary">
                  {showLaterRecovery ? "6–16 min easy" : "Optional relief"}
                </p>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-1.5 rounded-control border border-rule bg-sunken p-3.5">
              <span className="text-caption font-medium text-tertiary">Home core</span>
              <div className="min-w-0">
                <p
                  className={cn(
                    "num text-base font-semibold leading-tight tracking-tight",
                    homeCoreWeek?.completedToday
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-primary"
                  )}
                >
                  {homeCoreWeekCount} / wk
                </p>
                <p className="mt-0.5 text-caption text-tertiary">
                  {homeCoreWeek?.completedToday ? "Logged today" : "Optional 1–2 sets"}
                </p>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-1.5 rounded-control border border-rule bg-sunken p-3.5">
              <span className="text-caption font-medium text-tertiary">Relief &amp; resets</span>
              <div className="min-w-0">
                <p className="num text-base font-semibold leading-tight tracking-tight text-primary">
                  {backCareCount + undoCount} today
                </p>
                <p className="num mt-0.5 text-caption text-tertiary whitespace-normal">
                  {backCareCount} back · {undoCount} desk
                </p>
              </div>
            </div>
          </div>

          {/* Primary Start / Quick-Log CTA */}
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            {hasSessionBlocks && !sessionCompleted ? (
              <>
                <Button asChild variant="primary" size="lg" className="min-h-12 flex-1">
                  <a href="#session">
                    Start routine
                    <ArrowDownRight className="size-4" aria-hidden />
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  disabled={isPending}
                  onClick={() =>
                    handleLogCompletion(
                      program.logType,
                      program.logType === "POST_WORKOUT" && recoveryMode === "footFlare"
                        ? `${program.sessionTitle} - foot comfort routine`
                        : program.sessionTitle
                    )
                  }
                  className="min-h-12 sm:w-auto"
                >
                  {isPending && pendingType === program.logType ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <CheckCircle2 className="size-4" aria-hidden />
                  )}
                  Quick-log
                </Button>
              </>
            ) : showLaterRecovery && !laterRecoveryCompleted ? (
              <>
                <Button asChild variant="primary" size="lg" className="min-h-12 flex-1">
                  <a href="#later-recovery">
                    Open later recovery
                    <ArrowDownRight className="size-4" aria-hidden />
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  disabled={isPending}
                  onClick={() => handleLogCompletion("POST_WORKOUT", laterRecoveryTitle)}
                  className="min-h-12 sm:w-auto"
                >
                  {isPending && pendingType === "POST_WORKOUT" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <CheckCircle2 className="size-4" aria-hidden />
                  )}
                  Quick-log
                </Button>
              </>
            ) : (
              <Button asChild variant="secondary" size="lg" className="min-h-12 w-full">
                <a href={hasSessionBlocks ? "#session" : "#back-care"}>
                  {allScheduledDone ? "Review completed routines" : "Open optional relief"}
                  <ArrowDownRight className="size-4" aria-hidden />
                </a>
              </Button>
            )}
          </div>
        </section>
      </div>

      {/* 14-Day History & Consistency Strip */}
      {consistency ? (
        <MobilityConsistencyStrip summary={consistency} className="mt-6" />
      ) : null}

      {/* Section Jump Bar */}
      <nav aria-label="Mobility routines" className="mt-6 flex flex-wrap gap-2">
        <a
          href="#session"
          className="inline-flex min-h-11 items-center rounded-pill border border-rule bg-raised px-3.5 py-2 text-caption font-medium text-secondary transition-colors hover:border-rule-strong hover:text-primary"
        >
          Today’s routine
        </a>
        <a
          href="#home-core"
          className="inline-flex min-h-11 items-center rounded-pill border border-rule bg-raised px-3.5 py-2 text-caption font-medium text-secondary transition-colors hover:border-rule-strong hover:text-primary"
        >
          Home core
        </a>
        {showLaterRecovery ? (
          <a
            href="#later-recovery"
            className="inline-flex min-h-11 items-center rounded-pill border border-rule bg-raised px-3.5 py-2 text-caption font-medium text-secondary transition-colors hover:border-rule-strong hover:text-primary"
          >
            Later recovery
          </a>
        ) : null}
        <a
          href="#back-care"
          className="inline-flex min-h-11 items-center rounded-pill border border-rule bg-raised px-3.5 py-2 text-caption font-medium text-secondary transition-colors hover:border-rule-strong hover:text-primary"
        >
          Back care
        </a>
        <a
          href="#desk-reset"
          className="inline-flex min-h-11 items-center rounded-pill border border-rule bg-raised px-3.5 py-2 text-caption font-medium text-secondary transition-colors hover:border-rule-strong hover:text-primary"
        >
          Desk reset
        </a>
      </nav>

      {/* Pain Check-in & Movement Guidance */}
      <details
        className="mt-6 rounded-panel border border-rule bg-raised px-5 py-1"
        id="pain-check-in"
      >
        <summary className="flex min-h-14 cursor-pointer items-center text-body font-medium text-primary focus-visible:outline-2 focus-visible:outline-accent">
          Pain check-in &amp; movement guidance
        </summary>
        <div className="border-t border-rule pb-5 pt-4">
          <p className="text-row text-secondary">{program.todayPurpose}</p>
          <p className="mt-2.5 text-row text-secondary">{RIGHT_SOLE_PACE_RULE}</p>

          <Section title="Today's focus" className="mt-5">
            <div className="grid gap-3 md:grid-cols-3">
              {program.focus.map((item) => (
                <FocusCell key={item.label} label={item.label} value={item.value} note={item.note} />
              ))}
            </div>
          </Section>

          <Section className="mt-5">
            <PainCheckInCard latest={painCheckIn} timezone={timezone} />
            <p className="mt-4 border-t border-rule pt-3 text-caption text-tertiary">
              {RIGHT_SOLE_STOP_RULE}
            </p>
          </Section>
        </div>
      </details>

      <RoutineSection
        id="session"
        title={program.sessionTitle}
        summary={
          program.logType === "POST_WORKOUT" && recoveryMode === "footFlare"
            ? "Foot comfort routine puts seated ankle motion, calf mobility, supported balance, quiet foot pressure, and supported breathing first."
            : program.adaptationNote
        }
        duration={program.totalDuration}
        completed={sessionCompleted}
        isPending={isPending}
        isCurrentAction={pendingType === program.logType}
        actionLabel={program.logType === "PRE_WORKOUT" ? "Mark primer complete" : "Mark recovery complete"}
        onLog={() =>
          handleLogCompletion(
            program.logType,
            program.logType === "POST_WORKOUT" && recoveryMode === "footFlare"
              ? `${program.sessionTitle} - foot comfort routine`
              : program.sessionTitle
          )
        }
        headerAside={
          program.logType === "POST_WORKOUT" ? (
            <RecoveryModeControl value={recoveryMode} onChange={setRecoveryMode} />
          ) : undefined
        }
        meta={program.completionSummary}
        contextNote={program.logType === "POST_WORKOUT" ? symptomNote : undefined}
        hideAction={sessionBlocks.length === 0}
      >
        {sessionBlocks.length > 0 ? (
          <MobilityChecklist blocks={sessionBlocks} title="Today's mobility session" />
        ) : (
          <div className="rounded-panel border border-rule bg-raised p-5">
            <h3 className="text-row font-semibold text-primary">Complete rest</h3>
            <p className="mt-1 text-row text-secondary">
              No mobility block is scheduled today.
            </p>
          </div>
        )}
      </RoutineSection>

      {homeCoreWeek ? <HomeCoreRoutine key={homeCoreWeek.date} week={homeCoreWeek} /> : null}

      {showLaterRecovery ? (
        <RoutineSection
          id="later-recovery"
          title={laterRecoveryTitle}
          summary={
            recoveryMode === "footFlare"
              ? "Complete later today. Keep it easy. This is tissue-tolerance work, not another workout."
              : "Complete later in the day, at a comfortable pace."
          }
          duration="6–16 min"
          completed={laterRecoveryCompleted}
          isPending={isPending}
          isCurrentAction={pendingType === "POST_WORKOUT"}
          actionLabel="Mark recovery complete"
          onLog={() => handleLogCompletion("POST_WORKOUT", laterRecoveryTitle)}
          headerAside={<RecoveryModeControl value={recoveryMode} onChange={setRecoveryMode} />}
          meta={
            recoveryMode === "footFlare"
              ? "Effort 1-3/10. Pain 0-2/10 maximum. No aggressive stretching, no digging hard into the sole, and no extra fatigue."
              : "Keep effort at 1-3/10 and pain at 0-2/10. Finish without fatigue."
          }
          contextNote={symptomNote}
        >
          <MobilityChecklist blocks={laterRecoveryBlocks} title="Later recovery" />
        </RoutineSection>
      ) : null}

      <RoutineSection
        id="back-care"
        title="Back care — decompression routine"
        summary="Personal relief routine — available every day, including full rest days. Relief work, not training: gentle effort only, and stop any movement that increases pain or moves symptoms down the leg."
        duration={BACK_CARE_DECOMPRESSION.duration}
        completed={false}
        isPending={isPending}
        isCurrentAction={pendingType === "BACK_CARE"}
        actionLabel="Log back care"
        onLog={() => handleLogCompletion("BACK_CARE", "Back care — decompression routine")}
        meta={backCareCount > 0 ? `${backCareCount} logged today` : "As needed — no schedule, no required dose."}
      >
        <MobilityChecklist blocks={[BACK_CARE_DECOMPRESSION]} title="Back care — decompression routine" />
      </RoutineSection>

      <RoutineSection
        id="desk-reset"
        title="Optional desk reset"
        summary="Use this short reset when long sitting blocks stack up during the day."
        duration={UNDO_SITTING.duration}
        completed={false}
        isPending={isPending}
        isCurrentAction={pendingType === "UNDO_SITTING"}
        actionLabel="Log desk reset"
        onLog={() => handleLogCompletion("UNDO_SITTING")}
        meta={undoCount > 0 ? `${undoCount} logged today` : "Aim for two or three short resets."}
      >
        <MobilityChecklist blocks={undoBlocks} title="Desk reset" />
      </RoutineSection>
    </>
  );
}

function FocusCell({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="min-w-0 rounded-control border border-rule bg-sunken p-3.5">
      <p className="text-label text-tertiary">{label}</p>
      <p className="mt-1 text-row font-medium text-primary">{value}</p>
      <p className="mt-1 text-caption text-tertiary">{note}</p>
    </div>
  );
}

function RoutineSection({
  id,
  title,
  summary,
  duration,
  completed,
  isPending,
  isCurrentAction,
  actionLabel,
  onLog,
  children,
  headerAside,
  meta,
  contextNote,
  hideAction = false,
}: {
  id?: string;
  title: string;
  summary: string;
  duration?: string;
  completed: boolean;
  isPending: boolean;
  isCurrentAction: boolean;
  actionLabel: string;
  onLog: () => void;
  children: ReactNode;
  headerAside?: ReactNode;
  meta?: ReactNode;
  contextNote?: string;
  hideAction?: boolean;
}) {
  return (
    <Section
      id={id}
      title={title}
      className="scroll-mt-24"
      action={
        <span
          className={cn(
            "inline-flex items-center rounded-pill border px-2.5 py-0.5 text-caption font-medium",
            completed
              ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
              : "border-rule bg-sunken text-secondary"
          )}
        >
          {completed ? "Logged" : "Ready"}
        </span>
      }
    >
      <div className="rounded-panel border border-rule bg-raised p-5 sm:p-6">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <div className="min-w-0">
            {duration ? (
              <span className="num inline-flex items-center gap-1 rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-label text-secondary">
                <Clock className="size-3 text-tertiary" aria-hidden />
                {duration}
              </span>
            ) : null}
            <p className="mt-2 max-w-2xl text-row text-secondary">{summary}</p>
            {meta ? <p className="mt-1.5 max-w-2xl text-caption text-tertiary">{meta}</p> : null}
            {/* Guidance comes from reported symptoms, never from step totals. */}
            {contextNote ? <Notice className="mt-3 max-w-2xl">{contextNote}</Notice> : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {headerAside}
            {hideAction ? null : completed ? (
              <span className="inline-flex min-h-12 items-center gap-2 rounded-control border border-emerald-600/25 bg-emerald-500/10 px-4 py-2 text-row font-medium text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200">
                <CheckCircle2 className="size-4" aria-hidden />
                Logged
              </span>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={onLog}
                disabled={isPending}
                className="min-h-12 w-full sm:w-auto"
              >
                {isPending && isCurrentAction ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <CheckCircle2 className="size-4" aria-hidden />
                )}
                {actionLabel}
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-5">{children}</div>
    </Section>
  );
}

function RecoveryModeControl({
  value,
  onChange,
}: {
  value: RecoveryMode;
  onChange: (mode: RecoveryMode) => void;
}) {
  const options: Array<{ value: RecoveryMode; label: string; note: string }> = [
    {
      value: "standard",
      label: "Standard",
      note: "General easy mobility",
    },
    {
      value: "footFlare",
      label: "Foot comfort",
      note: "Optional gentle motion when comfortable",
    },
  ];

  return (
    <div className="w-full min-w-0 sm:w-auto sm:min-w-[19rem]">
      <p className="text-label text-tertiary">Recovery mode</p>
      <div
        className="mt-1.5 grid grid-cols-2 gap-0.5 rounded-pill border border-rule bg-sunken p-0.5"
        aria-label="Recovery mode"
      >
        {options.map((option) => {
          const isActive = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange(option.value)}
              className={cn(
                "min-h-12 rounded-pill px-3 py-2 text-caption font-medium leading-tight",
                "transition-colors duration-(--duration-fast) ease-(--ease-out) motion-reduce:transition-none",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                isActive ? "bg-ink text-on-ink" : "text-secondary hover:text-primary"
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-caption text-tertiary">
        {options.find((option) => option.value === value)?.note}
      </p>
    </div>
  );
}
