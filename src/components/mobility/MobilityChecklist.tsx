"use client";

import { toast } from "sonner";
import { DrillTimer } from "./DrillTimer";
import { useState } from "react";
import { Check, ChevronDown, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  FOOT_FLARE_RECOVERY_INTRO,
  FOOT_FLARE_RECOVERY_NOT_WORKOUT,
  FOOT_FLARE_RECOVERY_RULES,
  RECOVERY_INTRO,
  RECOVERY_STOP_NOTE,
  type MobilityBlock,
  type MobilityExercise,
  type RecoveryIntroVariant,
} from "@/lib/mobility";
import { cn } from "@/lib/utils";

/**
 * Collapse a full dose descriptor into a compact numeric prescription for the
 * badge ("1-2 sets of 5-10 slow circles each direction per ankle" -> "1-2×5-10/dir").
 * The full descriptor stays available in the expanded details and on hover.
 */
function compactDose(dose: string) {
  const compact = dose
    .toLowerCase()
    .replace(/–/g, "-")
    .replace(/\s*×\s*/g, "×")
    .replace(/(\d[\d.]*(?:-\d[\d.]*)?)\s*(?:sets?|rounds?)\s*(?:of|x)\s*/g, "$1×")
    .replace(/(\d)\s*x\s*(?=\d)/g, "$1×")
    .replace(/\bhold\s+/g, "")
    .replace(/\s*sets\b/g, "")
    .replace(/\s*sec(?:onds?)?\b/g, "s")
    .replace(/\s+min(?:utes?)?\b/g, "min")
    .replace(/\s+(?:slow|easy|gentle|controlled|quiet|calm|long|deep)\b/g, "")
    .replace(/\s*(?:circles?|reps?|repetitions?)\b/g, "")
    .replace(/\s*(?:each|per)\s+direction(?:\s+per\s+\w+)?\b/g, "/dir")
    .replace(/\s*(?:each|per)\s+side\b/g, "/side")
    .replace(/\s*(?:each|per)\s+(?:leg|foot)\b/g, "/leg")
    .replace(/\s*(?:each|per)\s+ankle\b/g, "/ankle")
    .replace(/\s*(?:each|per)\s+(?:arm|hand)\b/g, "/arm")
    .replace(/\s*(?:each|per)\s+stance\b/g, "/stance")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Unrecognized phrasing that stays long keeps the original wording.
  return compact.length > 0 && compact.length <= 24 ? compact : dose;
}

function extractSideBadge(dose: string): string | null {
  const lower = dose.toLowerCase();
  if (/(?:each|per)\s+direction/.test(lower)) return "Both directions";
  if (/(?:each|per)\s+ankle/.test(lower)) return "Each ankle";
  if (/(?:each|per)\s+foot/.test(lower)) return "Each foot";
  if (/(?:each|per)\s+leg/.test(lower)) return "Each leg";
  if (/(?:each|per)\s+(?:arm|hand)/.test(lower)) return "Each arm";
  if (/(?:each|per)\s+stance/.test(lower)) return "Each stance";
  if (/(?:each|per)\s+side/.test(lower)) return "Each side";
  return null;
}

function extractTargetBadge(category?: string): string | null {
  if (!category) return null;
  const primary = category.split("/")[0]?.trim();
  return primary && primary.length <= 28 ? primary : category.trim();
}

export function MobilityChecklist({
  blocks,
  title,
}: {
  blocks: MobilityBlock[];
  title: string;
}) {
  const allExercises = blocks.flatMap((block) => block.exercises);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [remainingOnly, setRemainingOnly] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const totalCount = allExercises.length;
  const checkedCount = checked.size;
  const allDone = checkedCount === totalCount && totalCount > 0;
  const progress = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;

  function markRemaining() {
    const added = blocks.flatMap(block => block.exercises.map((exercise, index) =>
      `${block.id}-${exercise.id}-${index}`)).filter(key => !checked.has(key));
    setChecked(new Set([...checked, ...added]));
    toast.success(`${added.length} drills checked off`, {
      action: { label: "Undo", onClick: () => setChecked(current => {
        const next = new Set(current);
        added.forEach(key => next.delete(key));
        return next;
      }) },
    });
  }

  function toggle(key: string) {
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function toggleExpanded(key: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  return (
    <div className="min-w-0 space-y-5">
      {/* Checklist completion bar — matches /weight goal progress visual grammar */}
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 rounded-panel border border-rule bg-raised p-3 md:static sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h3 className="sr-only md:not-sr-only text-row font-semibold tracking-normal text-primary">{title}</h3>
            <span className="num text-caption text-secondary whitespace-normal">
              {allDone
                ? `All ${totalCount} drills checked off`
                : `${checkedCount} of ${totalCount} drills complete`}
            </span>
          </div>

          <span
            className={cn(
              "num inline-flex items-center gap-1 rounded-pill border px-2.5 py-0.5 text-caption font-medium",
              allDone
                ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                : "border-accent-line bg-accent-subtle text-accent"
            )}
          >
            {allDone ? <Check className="size-3.5" aria-hidden /> : null}
            {progress}%
          </span>
        </div>

        <div
          role="progressbar"
          aria-label={`${title} completion`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="mt-2.5 h-2 overflow-hidden rounded-pill bg-sunken"
        >
          <div
            className={cn(
              "h-full rounded-pill transition-[width] duration-300 motion-reduce:transition-none",
              allDone ? "bg-emerald-600 dark:bg-emerald-400" : "bg-accent"
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
        <button type="button" aria-pressed={remainingOnly} onClick={() => setRemainingOnly(!remainingOnly)}
          className="min-h-11 rounded-pill border border-rule bg-raised px-3 text-caption aria-pressed:bg-ink aria-pressed:text-on-ink">
          Remaining only
        </button>
        <button type="button" onClick={markRemaining} disabled={allDone}
          className="min-h-11 rounded-control px-2 text-caption font-medium text-accent hover:bg-accent-subtle disabled:text-tertiary">
          {allDone ? "Checklist complete" : "Mark all remaining complete"}
        </button>
      </div>
      {/* Blocks */}
      <div className="space-y-6">
        {blocks.map((block, blockIndex) => {
          const blockKeys = block.exercises.map(
            (exercise, exerciseIndex) => `${block.id}-${exercise.id}-${exerciseIndex}`
          );
          const blockDoneCount = blockKeys.filter((k) => checked.has(k)).length;
          const blockComplete =
            block.exercises.length > 0 && blockDoneCount === block.exercises.length;

          if (remainingOnly && blockComplete) return null;
          return (
            <section
              key={block.title}
              aria-label={block.title}
              className="min-w-0 space-y-4"
            >
              {/* Block header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule pb-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-pill border border-rule bg-sunken px-2 py-0.5 text-label text-tertiary">
                      Block {blockIndex + 1}
                    </span>
                    <span className="num inline-flex items-center gap-1 rounded-pill border border-rule bg-sunken px-2 py-0.5 text-label text-secondary">
                      <Clock className="size-3 text-tertiary" aria-hidden />
                      {block.duration}
                    </span>
                    <span
                      className={cn(
                        "num inline-flex items-center rounded-pill border px-2 py-0.5 text-label",
                        blockComplete
                          ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                          : "border-rule bg-raised text-tertiary"
                      )}
                    >
                      {blockDoneCount}/{block.exercises.length} done
                    </span>
                  </div>
                  <p className="mt-2 text-body font-semibold text-primary">
                    {block.title}
                  </p>
                  <p className="mt-1 max-w-3xl text-caption leading-relaxed text-secondary">
                    {block.purpose}
                  </p>
                </div>
              </div>

              {block.recoveryIntro ? (
                <RecoveryIntro variant={block.recoveryIntroVariant ?? "standard"} />
              ) : null}

              {block.previousDayReason || getBlockAdaptationNote(block) ? (
                <BlockContext
                  previousDayReason={block.previousDayReason}
                  adaptationNote={getBlockAdaptationNote(block)}
                />
              ) : null}

              {/* Balanced 2-column desktop drill card grid stacking cleanly on 375px */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {block.exercises.map((exercise, exerciseIndex) => {
                  const key = `${block.id}-${exercise.id}-${exerciseIndex}`;
                  const detailsId = `mobility-details-${key}`;
                  const isDone = checked.has(key);
                  if (remainingOnly && isDone) return null;
                  const isExpanded = expanded.has(key);
                  const sideBadge = extractSideBadge(exercise.dose);
                  const targetBadge = extractTargetBadge(exercise.category);
                  const hasDetails = Boolean(
                    exercise.category ||
                      exercise.goal ||
                      exercise.setup ||
                      exercise.howTo?.length ||
                      exercise.breathingCue ||
                      exercise.beginnerPointers?.length ||
                      exercise.commonMistakes?.length ||
                      exercise.scaleDown?.length ||
                      exercise.progression?.length ||
                      exercise.completionTarget ||
                      exercise.painRule ||
                      exercise.intensity
                  );

                  return (
                    <article
                      key={key}
                      className={cn(
                        "flex min-w-0 flex-col justify-between rounded-panel border p-4 sm:p-5 transition-colors duration-(--duration-fast) ease-(--ease-out) motion-reduce:transition-none",
                        isDone
                          ? "border-emerald-600/30 bg-emerald-500/[0.06] dark:border-emerald-400/30 dark:bg-emerald-400/[0.08]"
                          : "border-rule bg-raised hover:border-rule-strong"
                      )}
                    >
                      <div className="min-w-0">
                        {/* Primary >=48px check-off tap target */}
                        <button
                          type="button"
                          onClick={() => toggle(key)}
                          aria-pressed={isDone}
                          className="group flex min-h-12 w-full min-w-0 items-start gap-3 rounded-control text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-(--duration-fast)",
                              isDone
                                ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-slate-950"
                                : "border-control-border bg-sunken text-transparent group-hover:border-accent"
                            )}
                          >
                            <Check className="size-3.5 stroke-[2.75]" />
                          </span>

                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={cn(
                                  "text-row font-semibold leading-snug break-words",
                                  isDone
                                    ? "text-secondary line-through decoration-emerald-600/50 dark:decoration-emerald-400/50"
                                    : "text-primary"
                                )}
                              >
                                {exercise.name}
                              </span>
                              <span
                                className={cn(
                                  "inline-flex shrink-0 items-center rounded-pill border px-2 py-0.5 text-[11px] font-medium",
                                  isDone
                                    ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                                    : "border-rule bg-sunken text-tertiary"
                                )}
                              >
                                {isDone ? "Done" : "Remaining"}
                              </span>
                            </span>

                            <span className="mt-1.5 block text-caption leading-relaxed text-secondary">
                              {exercise.cues}
                            </span>
                          </span>
                        </button>

                        {/* Crisp duration / side / target badges */}
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 pl-9">
                          <span
                            title={exercise.dose}
                            className="num inline-flex items-center rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-label text-primary whitespace-normal"
                          >
                            {compactDose(exercise.dose)}
                          </span>
                          {sideBadge ? (
                            <Badge variant="outline" className="rounded-pill px-2 py-0.5 text-label">
                              {sideBadge}
                            </Badge>
                          ) : null}
                          {targetBadge ? (
                            <Badge variant="secondary" className="rounded-pill px-2 py-0.5 text-label">
                              {targetBadge}
                            </Badge>
                          ) : null}
                        </div>
                      </div>

                      {!isDone && <DrillTimer dose={exercise.dose} onDone={() => toggle(key)} />}
                      {/* Expandable movement details */}
                      {hasDetails ? (
                        <div className="mt-4 border-t border-rule pt-3">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-controls={detailsId}
                            onClick={() => toggleExpanded(key)}
                            className="inline-flex min-h-12 w-full items-center justify-between gap-2 rounded-control border border-rule bg-sunken px-3 py-2 text-caption font-medium text-secondary transition-colors duration-(--duration-fast) ease-(--ease-out) hover:border-rule-strong hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
                          >
                            <span>How to do it &amp; form guide</span>
                            <ChevronDown
                              aria-hidden
                              className={cn(
                                "size-4 shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none",
                                isExpanded && "rotate-180"
                              )}
                            />
                          </button>

                          {isExpanded ? (
                            <MovementDetails exercise={exercise} detailsId={detailsId} />
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function RecoveryIntro({
  variant,
}: {
  variant: RecoveryIntroVariant;
}) {
  const isFootFlare = variant === "footFlare";
  const rules = isFootFlare
    ? FOOT_FLARE_RECOVERY_RULES
    : [
        "Effort: 1-3/10",
        "Pain: 0-2/10 maximum",
        "Breathing: calm enough to breathe through the nose",
        "Goal: finish looser and calmer with no fatigue",
      ];

  return (
    <div className="rounded-panel border border-rule bg-raised p-4 sm:p-5">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,0.75fr)]">
        <div className="min-w-0">
          <p className="text-label text-tertiary">Recovery intensity</p>
          <p className="mt-1.5 text-row text-secondary">
            {isFootFlare ? FOOT_FLARE_RECOVERY_INTRO : RECOVERY_INTRO}
          </p>
          {isFootFlare ? (
            <p className="mt-2 text-row font-medium text-primary">
              {FOOT_FLARE_RECOVERY_NOT_WORKOUT}
            </p>
          ) : null}
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
          {rules.map((rule) => (
            <p
              key={rule}
              className="rounded-control border border-rule bg-sunken px-3 py-1.5 text-caption text-secondary"
            >
              {rule}
            </p>
          ))}
        </div>
      </div>
      {/* The stop rule is a pain gate, so it takes the ember notice rather
          than sitting as quiet footer copy. */}
      <p className="mt-3 rounded-control border-l-2 border-ember-line bg-ember-surface px-3 py-2 text-row text-ember">
        <span className="font-medium">Safety note: </span>
        {RECOVERY_STOP_NOTE}
      </p>
    </div>
  );
}

// The RecoveryIntro panel already renders RECOVERY_STOP_NOTE as its safety
// footer, so a block whose adaptationNote is that same paragraph would repeat
// it verbatim — show it once.
function getBlockAdaptationNote(block: MobilityBlock) {
  if (block.recoveryIntro && block.adaptationNote === RECOVERY_STOP_NOTE) {
    return undefined;
  }
  return block.adaptationNote;
}

function BlockContext({
  previousDayReason,
  adaptationNote,
}: {
  previousDayReason?: string;
  adaptationNote?: string;
}) {
  return (
    <div className="grid gap-3 rounded-panel border border-rule bg-sunken p-4 md:grid-cols-2">
      {previousDayReason ? (
        <DetailCopy label="Previous-day reset" value={previousDayReason} />
      ) : null}
      {adaptationNote ? (
        <DetailCopy label="How to use this block" value={adaptationNote} />
      ) : null}
    </div>
  );
}

function MovementDetails({
  exercise,
  detailsId,
}: {
  exercise: MobilityExercise;
  detailsId: string;
}) {
  return (
    <div
      id={detailsId}
      className="mt-3 rounded-control border border-rule bg-sunken p-4"
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <DetailCopy label="Prescribed dose" value={exercise.dose} />
          {exercise.category ? <DetailCopy label="Category" value={exercise.category} /> : null}
        </div>
        <DetailCopy label="Goal" value={exercise.goal} />
        {exercise.setup ? <DetailCopy label="Setup" value={exercise.setup} /> : null}
        {exercise.breathingCue ? <DetailCopy label="Breathing cue" value={exercise.breathingCue} /> : null}
        <NumberedSteps label="How to do it" items={exercise.howTo} />
        <DetailList label="Pointers" items={exercise.beginnerPointers} />
        <DetailList label="Common mistakes" items={exercise.commonMistakes} />
        <DetailList label="Scale down" items={exercise.scaleDown} />
        <DetailList label="Progression" items={exercise.progression} />
        <div className="grid gap-3 border-t border-rule pt-3 sm:grid-cols-2">
          <DetailCopy label="Completion target" value={exercise.completionTarget} />
          {exercise.painRule ? <DetailCopy label="Pain rule" value={exercise.painRule} /> : null}
        </div>
        <IntensityBox exercise={exercise} />
      </div>
    </div>
  );
}

function IntensityBox({
  exercise,
}: {
  exercise: MobilityExercise;
}) {
  return (
    <div>
      <p className="text-label text-tertiary">Intensity</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {[
          exercise.intensity.effort,
          exercise.intensity.pain,
          exercise.intensity.breathing,
          exercise.intensity.goal,
        ].map((item) => (
          <p
            key={item}
            className="rounded-control border border-rule bg-raised px-2.5 py-1.5 text-caption text-secondary"
          >
            {item}
          </p>
        ))}
      </div>
    </div>
  );
}

function DetailCopy({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-label text-tertiary">{label}</p>
      <p className="mt-1 text-row text-secondary break-words">{value}</p>
    </div>
  );
}

function NumberedSteps({
  label,
  items,
}: {
  label: string;
  items?: string[];
}) {
  if (!items?.length) {
    return null;
  }

  const rows = items.reduce<{
    stepNumber: number;
    rows: Array<{ item: string; isSectionLabel: boolean; stepNumber: number }>;
  }>(
    (acc, item) => {
      const isSectionLabel = item.startsWith("Part ");
      if (isSectionLabel) {
        return {
          stepNumber: acc.stepNumber,
          rows: [...acc.rows, { item, isSectionLabel, stepNumber: 0 }],
        };
      }

      const nextStepNumber = acc.stepNumber + 1;
      return {
        stepNumber: nextStepNumber,
        rows: [...acc.rows, { item, isSectionLabel, stepNumber: nextStepNumber }],
      };
    },
    { stepNumber: 0, rows: [] }
  ).rows;

  return (
    <div>
      <p className="text-label text-tertiary">{label}</p>
      <div className="mt-2 space-y-2">
        {rows.map((row) => {
          if (row.isSectionLabel) {
            return (
              <p key={row.item} className="pt-1 text-label text-primary">
                {row.item.replace(/:$/, "")}
              </p>
            );
          }

          return (
            <div key={`${row.stepNumber}-${row.item}`} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2 text-row text-secondary">
              <span className="num mt-0.5 flex size-5 items-center justify-center rounded-pill border border-rule bg-raised text-label text-primary">
                {row.stepNumber}
              </span>
              <p className="min-w-0 break-words">{row.item}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DetailList({
  label,
  items,
}: {
  label: string;
  items?: string[];
}) {
  if (!items?.length) {
    return null;
  }

  return (
    <div>
      <p className="text-label text-tertiary">{label}</p>
      <ul className="mt-2 space-y-2">
        {items.map((item) => (
          <li key={item} className="grid grid-cols-[0.45rem_minmax(0,1fr)] gap-2 text-row text-secondary">
            <span className="mt-[0.65em] size-1 rounded-pill bg-accent" />
            <span className="min-w-0 break-words">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
