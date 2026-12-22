import type { ReactNode } from "react";
import { Check, Clock3 } from "lucide-react";
import { Progress } from "@/components/ui/progress";

type SessionBannerProps = {
  label: string;
  title: string;
  detail?: string;
  minutes: number;
  mandatorySets: number;
  optionalSets: number;
  movementCount: number;
  active?: boolean;
  completed?: boolean;
  savedSets?: number;
  children: ReactNode;
};

export function SessionBanner({
  label, title, detail, minutes, mandatorySets, optionalSets, movementCount,
  active, completed, savedSets, children,
}: SessionBannerProps) {
  const [name, ...description] = title.split(" — ");
  const dayLabel = /^(Saturday|Sunday)$/.test(name);
  const heading = dayLabel ? description.join(" — ").split(": ")[0] : name;
  const summary = dayLabel ? description.join(" — ").split(": ").slice(1).join(": ") : description.join(" — ");
  const showProgress = active && savedSets != null && mandatorySets > 0;
  return (
    <section className="session-banner" aria-label={label} data-active={active || undefined}>
      <div className="session-meta">
        <p className="session-kicker">
          {completed ? <Check size={16} strokeWidth={2.5} aria-hidden /> : null}
          {label}
        </p>
        <span className="session-duration"><Clock3 size={15} aria-hidden />~{minutes} min</span>
      </div>
      <h2 title={title}>{heading || name}</h2>
      {summary || detail ? <p className="session-summary">{summary || detail}</p> : null}
      <div className="session-numbers">
        <span>
          {showProgress ? <strong>{savedSets} / </strong> : null}
          {mandatorySets} sets{showProgress ? " saved" : ""}
          {optionalSets > 0 ? ` + ${optionalSets} optional` : ""}
        </span>
        <span>{movementCount} exercises</span>
      </div>
      {showProgress ? (
        <Progress
          aria-label="Saved sets in this session"
          aria-valuetext={`${savedSets} of ${mandatorySets} planned sets saved`}
          value={Math.round(100 * savedSets / mandatorySets)}
        />
      ) : null}
      <div className="session-actions">{children}</div>
    </section>
  );
}
