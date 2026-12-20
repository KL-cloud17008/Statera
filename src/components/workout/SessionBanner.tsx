import type { ReactNode } from "react";
import { Clock3, Dumbbell, Layers3 } from "lucide-react";

type SessionBannerProps = {
  label: string;
  title: string;
  detail?: string;
  minutes: number;
  mandatorySets: number;
  optionalSets: number;
  movementCount: number;
  children: ReactNode;
};

export function SessionBanner({
  label, title, detail, minutes, mandatorySets, optionalSets, movementCount, children,
}: SessionBannerProps) {
  const [name, ...description] = title.split(" — ");
  const dayLabel = /^(Saturday|Sunday)$/.test(name);
  const heading = dayLabel ? description.join(" — ").split(": ")[0] : name;
  const summary = dayLabel ? description.join(" — ").split(": ").slice(1).join(": ") : description.join(" — ");
  return (
    <section className="session-banner" aria-label={label}>
      <div className="session-banner-copy">
        <p className="session-kicker"><Dumbbell size={16} aria-hidden />{label}</p>
        <h2 title={title}>{heading}</h2>
        {summary || detail ? <p className="session-summary">{summary || detail}</p> : null}
      </div>
      <div className="session-numbers">
        <span><Clock3 size={16} aria-hidden />~{minutes} min</span>
        <span><Layers3 size={16} aria-hidden />{mandatorySets} sets{optionalSets > 0 ? ` + ${optionalSets} optional` : ""}</span>
        <span>{movementCount} exercises</span>
      </div>
      <div className="session-actions">{children}</div>
    </section>
  );
}
