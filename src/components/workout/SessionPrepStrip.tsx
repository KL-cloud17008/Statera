import { SESSION_PREP_ITEMS } from "@/lib/training-session";

/**
 * The non-loggable arrival protocol. It deliberately carries no Weight/Reps/RPE
 * columns — that is what separates prep from the working-set ledger — so it
 * renders as plain captioned items rather than as ledger rows.
 *
 * Shared by the session logger, the day preview, and the full plan; the copy
 * differs by context and is supplied by the caller.
 */
export function SessionPrepStrip({ note }: { note: string }) {
  return (
    <div className="min-w-0">
      <p className="text-row text-secondary">{note}</p>
      <div className="mt-3.5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
        {SESSION_PREP_ITEMS.map((item) => (
          <div
            key={item.label}
            className="min-w-0 rounded-control border border-rule bg-sunken/50 p-3"
          >
            <p className="text-row font-medium text-primary">{item.label}</p>
            <p className="mt-1 text-caption leading-snug text-tertiary">{item.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
