import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ArrowRight, CircleDot, Footprints, RotateCcw, ShieldCheck, Spline, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Figure, PageTitle, Section } from "@/components/ui/ledger";
import { HOME_CORE_PROGRESSION, HOME_CORE_PURPOSE, HOME_CORE_SAFETY, HOME_CORE_SCHEDULE, getHomeCoreBlock } from "@/lib/home-core";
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

/**
 * The reference/system surface.
 *
 * This page explains what each block is FOR and how it progresses. It
 * deliberately does not reproduce per-drill dosage — that lives on Mobility,
 * which is the working surface — and it carries no logging controls. Every
 * block links into the matching Mobility section to actually perform it.
 */
export default function FlexibilityBalancePage() {
  const programs = getAllMobilityPrograms();
  const allBlocks = programs.flatMap((program) => program.blocks);
  const dailyMinimum = allBlocks.find((block) => block.id === "daily-lower-leg-base") ?? allBlocks[0];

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

  return (
    <>
      <PageTitle
        title="Flexibility & Balance"
        lead="Home core strength, ankle range, foot control and supported balance."
      />

      <nav aria-label="Movement reference sections" className="page-jump-index my-4"><a href="#home-core">Home core</a><a href="#ankle-range">Ankle range</a><a href="#supported-balance">Balance</a><a href="#weekday-recovery">Recovery</a><a href="#walking-resilience">Walking</a><a href="#back-care">Back care</a></nav>

      {/* Figures print directly on the canvas. Ink chrome is reserved for the
          rail and the masthead — a dark block mid-page is the card-era idiom
          the ledger grammar removed. */}
      <Section className="mt-6">
        <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Figure label="Daily minimum" value={dailyMinimum.duration} detail="Lower-leg base" />
          <Figure label="Balance" value={balanceDrills.length} detail="Supported drills" />
          <Figure label="Later recovery" value="8-16 min" detail="Every training day" />
          <Figure label="Foot comfort" value={footFlareBlock.duration} detail="As needed" />
        </dl>
      </Section>

      <Section title="When to use each routine">
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-4">
          <ContextLine label="Before lower-body" value="Daily base + hip / hinge prep" href="/mobility#session" />
          <ContextLine label="Before upper-body" value="Daily base + thoracic / shoulder mobility" href="/mobility#session" />
          <ContextLine label="After long walking" value="Ankle motion + gentle calf / soleus reset" href="/mobility#later-recovery" />
          <ContextLine label="Saturday rest" value="Optional easy reset for 0–8 min" href="/mobility#session" />
        </div>
      </Section>

      <div className="mt-8 grid items-start gap-x-10 gap-y-8 xl:grid-cols-2">
      <ReferenceBlock
        id="home-core"
        icon={Activity}
        eyebrow="Home strength / abdominals + obliques"
        title="Beginner home core"
        purpose={HOME_CORE_PURPOSE}
        standards={[
          `${HOME_CORE_SCHEDULE} for a missed gym abs session.`,
          "Best after the gym or later at home. Before the gym, use the easy one-set option and finish fresh.",
          "Lying leg raises, reach-up crunches, leg-slide bird dogs and knee-supported side planks. No equipment needed.",
          "Start at one set and build to two when comfortable. Rest between sets; breathe throughout and keep a few clean reps or seconds in reserve.",
        ]}
        progression={[...HOME_CORE_PROGRESSION]}
        safety={HOME_CORE_SAFETY}
        drillCount={getHomeCoreBlock("intro").exercises.length}
        href="/mobility#home-core"
        hrefLabel="Open home core routine"
      />

      <ReferenceBlock
        id="ankle-range"
        icon={CircleDot}
        eyebrow="Ankle range"
        title="Controlled range before load"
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

      <ReferenceBlock
        id="supported-balance"
        icon={ShieldCheck}
        eyebrow="Foot control / balance"
        title="Supported control before challenge"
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

      <ReferenceBlock
        id="weekday-recovery"
        icon={RotateCcw}
        eyebrow="Recovery"
        /* Pinned copy: tests/workout-plan.test.mjs asserts this exact heading. */
        title="Weekday recovery blocks"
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

      <ReferenceBlock
        id="walking-resilience"
        icon={Footprints}
        eyebrow="Walking resilience"
        title={footFlareBlock.title}
        purpose={FOOT_FLARE_RECOVERY_INTRO}
        standards={[...FOOT_FLARE_RECOVERY_RULES]}
        safety={FOOT_FLARE_RECOVERY_NOT_WORKOUT}
        trigger="Choose this routine if comfortable. At 3/10, continue only with stable symptoms and normal gait; above 3/10 or with increasing symptoms, reduce load, range, or pace."
        progression={collectProgression(footFlareBlock)}
        drillCount={footFlareBlock.exercises.length}
        href="/mobility#later-recovery"
        hrefLabel="Open later recovery"
      />

      <ReferenceBlock
        id="back-care"
        icon={Spline}
        eyebrow="Recovery / back care"
        title={BACK_CARE_DECOMPRESSION.title}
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
    </>
  );
}

function ReferenceBlock({
  id,
  icon: Icon,
  eyebrow,
  title,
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
    <Section id={id} className={id === "home-core" ? "scroll-mt-24" : undefined}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-label text-tertiary">{eyebrow}</p>
          <h2 className="mt-1 normal-case tracking-normal text-body font-medium text-primary">
            {title}
          </h2>
        </div>
        {/* Decorative: the eyebrow already names the block. */}
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-faint" strokeWidth={1.5} />
      </div>

      <p className="mt-2 max-w-2xl text-row text-secondary">{purpose}</p>

      {trigger ? (
        <p className="mt-3 max-w-2xl rounded-control border-l-2 border-ember-line bg-ember-surface px-3 py-2 text-row text-ember">
          {trigger}
        </p>
      ) : null}

      <div className="mt-5 grid gap-x-8 gap-y-5 md:grid-cols-2">
        <PrincipleList title="Standard" items={standards} />
        <PrincipleList title="Progression" items={progression} />
      </div>

      {safety ? (
        <p className="mt-4 max-w-2xl border-t border-rule pt-3 text-caption text-tertiary">
          <span className="font-medium text-primary">Safety: </span>
          {safety}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-3">
        <Badge variant="secondary">
          {drillCount} {drillCount === 1 ? "drill" : "drills"}
        </Badge>
        {/* Doses and logging live on Mobility; this is the way in. */}
        <Link
          href={href}
          className="inline-flex min-h-touch items-center gap-1.5 text-row font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {hrefLabel}
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </Section>
  );
}

function PrincipleList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div>
      <h3>{title}</h3>
      <ul className="mt-2 space-y-1.5">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2 text-row text-secondary">
            <span aria-hidden className="mt-1.5 size-1 shrink-0 rounded-pill bg-accent" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ContextLine({ label, value, href }: { label: string; value: string; href: string }) {
  return (
    <div className="border-t border-rule pt-3">
      <p className="text-label text-tertiary">{label}</p>
      <p className="mt-1 text-row font-medium text-primary">{value}</p>
      <Link href={href} className="mt-2 inline-flex min-h-touch items-center gap-1 text-caption text-secondary underline-offset-4 hover:text-primary hover:underline">
        Open protocol <ArrowRight className="size-3.5" aria-hidden />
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
