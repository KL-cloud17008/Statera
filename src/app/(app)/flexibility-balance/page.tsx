import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CircleDot,
  Clock,
  Footprints,
  RotateCcw,
  ShieldCheck,
  Spline,
  type LucideIcon,
} from "lucide-react";
import {
  FlexibilityLiveOverview,
  FlexibilityLiveOverviewFallback,
} from "@/components/mobility/FlexibilityLiveOverview";
import { MobilityChecklist } from "@/components/mobility/MobilityChecklist";
import { Badge } from "@/components/ui/badge";
import { PageTitle, Section } from "@/components/ui/ledger";
import {
  HOME_CORE_PROGRESSION,
  HOME_CORE_PURPOSE,
  HOME_CORE_SAFETY,
  HOME_CORE_SCHEDULE,
  getHomeCoreBlock,
} from "@/lib/home-core";
import {
  BACK_CARE_DECOMPRESSION,
  FOOT_FLARE_RECOVERY_INTRO,
  FOOT_FLARE_RECOVERY_NOT_WORKOUT,
  FOOT_FLARE_RECOVERY_RULES,
  RECOVERY_INTRO,
  RECOVERY_STOP_NOTE,
  REQUIRED_LATER_RECOVERY,
  getAllMobilityPrograms,
  getRequiredLaterRecoveryBlocks,
  type MobilityBlock,
  type MobilityExercise,
} from "@/lib/mobility";

export const metadata: Metadata = {
  title: "Flexibility & Balance | Athanor",
  description:
    "The reference for home core strength, mobility and balance — purpose, standards and progression. Perform and log routines on Mobility.",
};

// Optional practice uses local checkmarks. Scheduled completion stays on Mobility.
export default function FlexibilityBalancePage() {
  const programs = getAllMobilityPrograms();
  const allBlocks = programs.flatMap((program) => program.blocks);
  const dailyMinimum =
    allBlocks.find((block) => block.id === "daily-lower-leg-base") ?? allBlocks[0];

  if (!dailyMinimum) {
    return null;
  }

  const balanceDrills = uniqueExercises(
    allBlocks
      .flatMap((block) => block.exercises)
      .filter((exercise) =>
        /balance/i.test(`${exercise.category ?? ""} ${exercise.name} ${exercise.goal}`)
      )
  );
  const footFlareBlock = getRequiredLaterRecoveryBlocks("footFlare", 1)[0] ?? dailyMinimum;
  const homeCoreBlock = getHomeCoreBlock("intro");
  const totalSystemDrills =
    homeCoreBlock.exercises.length +
    dailyMinimum.exercises.length +
    balanceDrills.length +
    REQUIRED_LATER_RECOVERY.exercises.length +
    footFlareBlock.exercises.length +
    BACK_CARE_DECOMPRESSION.exercises.length;

  return (
    <>
      <PageTitle
        title="Flexibility & Balance"
        lead="Home core strength, ankle range, foot control and supported balance."
        action={
          <Link
            href="/mobility"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-rule bg-raised px-3.5 py-2 text-caption font-medium text-secondary transition-colors hover:border-rule-strong hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Open Mobility
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        }
      />

      <Suspense fallback={<FlexibilityLiveOverviewFallback />}>
        <FlexibilityLiveOverview
          metrics={{
            dailyMinimumDuration: dailyMinimum.duration,
            balanceDrillCount: balanceDrills.length,
            footFlareDuration: footFlareBlock.duration,
            totalSystemDrills,
          }}
        />
      </Suspense>

      <nav aria-label="Movement reference sections" className="mt-6 flex flex-wrap gap-2">
        {[
          { href: "#practice", label: "Practice drills" },
          { href: "#home-core", label: "Home core" },
          { href: "#ankle-range", label: "Ankle range" },
          { href: "#supported-balance", label: "Balance" },
          { href: "#weekday-recovery", label: "Recovery" },
          { href: "#walking-resilience", label: "Walking" },
          { href: "#back-care", label: "Back care" },
        ].map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="inline-flex min-h-11 items-center rounded-pill border border-rule bg-raised px-3.5 py-2 text-caption font-medium text-secondary transition-colors hover:border-rule-strong hover:text-primary"
          >
            {item.label}
          </a>
        ))}
      </nav>

      <details id="practice" className="mt-5 min-w-0 scroll-mt-24">
        <summary className="min-h-12 cursor-pointer rounded-panel border border-rule bg-raised px-4 py-3 text-row font-medium">
          Practice ankle range &amp; balance · hold timers
        </summary>
        <p className="my-3 text-caption text-secondary">Practice checks stay on this page. Log scheduled routines on Mobility.</p>
        <MobilityChecklist title="Ankle range & balance" blocks={[
          dailyMinimum,
          { id: "balance-practice", title: "Supported balance", duration: "2–5 min",
            purpose: "Keep support within reach and your eyes open.",
            exercises: balanceDrills.filter(drill => !dailyMinimum.exercises.some(other => other.id === drill.id)) },
        ].filter(block => block.exercises.length)} />
      </details>

      <Section title="When to use each routine" className="mt-8">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <ContextCard
            label="Before lower-body"
            value="Daily base + hip / hinge prep"
            duration="6–10 min"
            href="/mobility#session"
          />
          <ContextCard
            label="Before upper-body"
            value="Daily base + thoracic / shoulder mobility"
            duration="6–10 min"
            href="/mobility#session"
          />
          <ContextCard
            label="After long walking"
            value="Ankle motion + gentle calf / soleus reset"
            duration="6–16 min"
            href="/mobility#later-recovery"
          />
          <ContextCard
            label="Sunday rest"
            value="Optional easy reset for 0–8 min"
            duration="0–8 min"
            href="/mobility#session"
          />
        </div>
      </Section>

      <Section title="Standards & progression" className="mt-8">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <ReferenceCard
            id="home-core"
            icon={Activity}
            eyebrow="Home strength / abdominals + obliques"
            title="Beginner home core"
            duration={homeCoreBlock.duration}
            purpose={HOME_CORE_PURPOSE}
            standards={[
              `${HOME_CORE_SCHEDULE} for a missed gym abs session.`,
              "Best after the gym or later at home. Before the gym, use the easy one-set option and finish fresh.",
              "Lying leg raises, reach-up crunches, leg-slide bird dogs and knee-supported side planks. No equipment needed.",
              "Start at one set and build to two when comfortable. Rest between sets; breathe throughout and keep a few clean reps or seconds in reserve.",
            ]}
            progression={[...HOME_CORE_PROGRESSION]}
            safety={HOME_CORE_SAFETY}
            drillCount={homeCoreBlock.exercises.length}
            href="/mobility#home-core"
            hrefLabel="Open home core routine"
          />

          <ReferenceCard
            id="ankle-range"
            icon={CircleDot}
            eyebrow="Ankle range"
            title="Controlled range before load"
            duration={dailyMinimum.duration}
            purpose={dailyMinimum.purpose}
            standards={[
              "Runs every day, training or rest.",
              "Comfort work, not training — it should never add fatigue.",
              `Time budget: ${dailyMinimum.duration}.`,
            ]}
            progression={collectProgression(dailyMinimum)}
            drillCount={dailyMinimum.exercises.length}
            href="/mobility#session"
            hrefLabel="Run today's protocol"
          />

          <ReferenceCard
            id="supported-balance"
            icon={ShieldCheck}
            eyebrow="Foot control / balance"
            title="Supported control before challenge"
            duration="2–5 min"
            purpose="Balance work stays supported, low risk, and repeatable. It builds ankle and hip control for walking load, not a wobble-board challenge."
            standards={[
              "Always within reach of support.",
              "Progress support first, then duration — never instability first.",
              "Stop on any sharp pain, dizziness, or loss of control.",
            ]}
            progression={[
              "Two hands on support, then one hand, then fingertips.",
              "Hold longer at a given level before removing support.",
              "Eyes open throughout; do not close the eyes to add difficulty.",
            ]}
            drillCount={balanceDrills.length}
            href="/mobility#session"
            hrefLabel="Run today's protocol"
          />

          <ReferenceCard
            id="weekday-recovery"
            icon={RotateCcw}
            eyebrow="Recovery"
            /* Pinned copy: tests/workout-plan.test.mjs asserts this exact heading. */
            title="Weekday recovery blocks"
            duration="6–16 min"
            purpose={RECOVERY_INTRO}
            standards={[
              "Separate same-day block — not immediately after training.",
              "Effort 1-3/10, pain 0-2/10 maximum, no fatigue.",
              "Required means consistently completed, not intense.",
            ]}
            safety={RECOVERY_STOP_NOTE}
            progression={collectProgression(REQUIRED_LATER_RECOVERY)}
            drillCount={REQUIRED_LATER_RECOVERY.exercises.length}
            href="/mobility#later-recovery"
            hrefLabel="Open later recovery"
          />

          <ReferenceCard
            id="walking-resilience"
            icon={Footprints}
            eyebrow="Walking resilience"
            title={footFlareBlock.title}
            duration={footFlareBlock.duration}
            purpose={FOOT_FLARE_RECOVERY_INTRO}
            standards={[...FOOT_FLARE_RECOVERY_RULES]}
            safety={FOOT_FLARE_RECOVERY_NOT_WORKOUT}
            trigger="Choose this routine if comfortable. At 3/10, continue only with stable symptoms and normal gait; above 3/10 or with increasing symptoms, reduce load, range, or pace."
            progression={collectProgression(footFlareBlock)}
            drillCount={footFlareBlock.exercises.length}
            href="/mobility#later-recovery"
            hrefLabel="Open later recovery"
          />

          <ReferenceCard
            id="back-care"
            icon={Spline}
            eyebrow="Recovery / back care"
            title={BACK_CARE_DECOMPRESSION.title}
            duration={BACK_CARE_DECOMPRESSION.duration}
            purpose={BACK_CARE_DECOMPRESSION.purpose}
            standards={[
              "Available every day, including full rest days.",
              "Relief work, not training — gentle effort only.",
              "No schedule and no required dose.",
            ]}
            safety={BACK_CARE_DECOMPRESSION.adaptationNote}
            progression={[
              "Stop any movement that increases pain or moves symptoms down the leg.",
              "Scale range and support before adding time.",
            ]}
            drillCount={BACK_CARE_DECOMPRESSION.exercises.length}
            href="/mobility#back-care"
            hrefLabel="Open back care"
          />
        </div>
      </Section>
    </>
  );
}

function ReferenceCard({
  id,
  icon: Icon,
  eyebrow,
  title,
  duration,
  purpose,
  standards,
  progression,
  safety,
  trigger,
  drillCount,
  href,
  hrefLabel,
}: {
  id: string;
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  duration: string;
  purpose: string;
  standards: string[];
  progression: string[];
  safety?: string;
  trigger?: string;
  drillCount: number;
  href: string;
  hrefLabel: string;
}) {
  return (
    <article
      id={id}
      className="flex min-w-0 scroll-mt-24 flex-col justify-between rounded-panel border border-rule bg-raised p-5 sm:p-6"
    >
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-label text-tertiary">{eyebrow}</p>
            <h3 className="mt-1 text-body font-semibold tracking-normal text-primary">
              {title}
            </h3>
          </div>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-control border border-rule bg-sunken text-secondary">
            <Icon aria-hidden className="size-4" strokeWidth={1.75} />
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="num inline-flex items-center gap-1 rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-label text-secondary">
            <Clock className="size-3 text-tertiary" aria-hidden />
            {duration}
          </span>
          <Badge variant="secondary" className="num rounded-pill px-2.5 py-0.5 text-label">
            {drillCount} {drillCount === 1 ? "drill" : "drills"}
          </Badge>
        </div>

        <p className="mt-3 text-row text-secondary">{purpose}</p>

        {trigger ? (
          <p className="mt-3 rounded-control border-l-2 border-ember-line bg-ember-surface px-3 py-2 text-row text-ember">
            {trigger}
          </p>
        ) : null}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <PrincipleList title="Standard" items={standards} />
          <PrincipleList title="Progression" items={progression} />
        </div>

        {safety ? (
          <p className="mt-4 border-t border-rule pt-3 text-caption text-tertiary">
            <span className="font-medium text-primary">Safety: </span>
            {safety}
          </p>
        ) : null}
      </div>

      <div className="mt-4 border-t border-rule pt-3">
        <Link
          href={href}
          className="inline-flex min-h-12 w-full items-center justify-between gap-2 rounded-control border border-rule bg-sunken px-3.5 py-2 text-row font-medium text-primary transition-colors hover:border-rule-strong hover:bg-row-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span>{hrefLabel}</span>
          <ArrowRight aria-hidden className="size-4 shrink-0 text-secondary" />
        </Link>
      </div>
    </article>
  );
}

function PrincipleList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="min-w-0 rounded-control border border-rule bg-sunken p-3.5">
      <h4 className="text-label text-tertiary">{title}</h4>
      <ul className="mt-2 space-y-1.5">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2 text-caption leading-relaxed text-secondary">
            <span aria-hidden className="mt-1.5 size-1 shrink-0 rounded-pill bg-accent" />
            <span className="min-w-0 break-words">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ContextCard({
  label,
  value,
  duration,
  href,
}: {
  label: string;
  value: string;
  duration: string;
  href: string;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between rounded-panel border border-rule bg-raised p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-label text-tertiary">{label}</p>
          <span className="num text-label text-tertiary">{duration}</span>
        </div>
        <p className="mt-1.5 text-row font-medium text-primary">{value}</p>
      </div>
      <Link
        href={href}
        className="mt-3 inline-flex min-h-12 items-center gap-1.5 text-caption font-medium text-secondary underline-offset-4 hover:text-primary hover:underline"
      >
        Open protocol
        <ArrowRight className="size-3.5" aria-hidden />
      </Link>
    </div>
  );
}

/**
 * Block-level progression logic, gathered from the drills' own progression and
 * scale-down notes. This is the principle, not the prescription — no dose is
 * carried across.
 */
function collectProgression(block: MobilityBlock): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const exercise of block.exercises) {
    for (const note of [...(exercise.progression ?? []), ...exercise.scaleDown]) {
      const trimmed = note.trim();
      if (!trimmed || seen.has(trimmed)) {
        continue;
      }
      seen.add(trimmed);
      out.push(trimmed);
    }
  }

  return out.slice(0, 4);
}

function uniqueExercises(exercises: MobilityExercise[]) {
  const seen = new Set<string>();
  return exercises.filter((exercise) => {
    if (seen.has(exercise.name)) {
      return false;
    }
    seen.add(exercise.name);
    return true;
  });
}
