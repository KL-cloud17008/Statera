"use client";

import { useEffect, useState, type ReactNode } from "react";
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
  const [finish, setFinish] = useState("");
  useEffect(() => {
    if (active || completed) return;
    const update = () => setFinish(new Date(Date.now() + minutes * 60_000)
      .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }));
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [minutes, active, completed]);
  const [name, ...description] = title.split(" — ");
  const dayLabel = /^(Saturday|Sunday)$/.test(name);
  const heading = dayLabel ? description.join(" — ").split(": ")[0] : name;
  const summary = dayLabel ? description.join(" — ").split(": ").slice(1).join(": ") : description.join(" — ");
  const showProgress = active && savedSets != null && mandatorySets > 0;
  return (
    <section
      className="session-banner min-w-0 !gap-3 !p-5 sm:!p-6"
      aria-label={label}
      data-active={active || undefined}
    >
      <div className="session-meta border-b border-white/15 pb-2.5">
        <p className="session-kicker">
          {completed ? <Check size={16} strokeWidth={2.5} aria-hidden /> : null}
          {label}
        </p>
        <span className="session-duration num rounded-pill bg-white/12 px-2.5 py-0.5 text-caption">
          <Clock3 size={14} aria-hidden />~{minutes} min{finish && !completed && !active ? ` · finishes ~${finish}` : ""}
        </span>
      </div>
      <div className="min-w-0 space-y-1">
        <h2 title={title} className="!text-2xl sm:!text-[1.625rem]">{heading || name}</h2>
        {summary || detail ? <p className="session-summary">{summary || detail}</p> : null}
      </div>
      <div className="session-numbers num border-t border-white/15 pt-3">
        <span className="rounded-pill bg-white/12 px-2.5 py-0.5 text-caption font-medium whitespace-normal">
          {showProgress ? <strong>{savedSets} / </strong> : null}
          {mandatorySets} sets{showProgress ? " saved" : ""}
          {optionalSets > 0 ? ` + ${optionalSets} optional` : ""}
        </span>
        <span className="text-caption opacity-90">{movementCount} exercises</span>
      </div>
      {showProgress ? (
        <Progress
          aria-label="Saved sets in this session"
          aria-valuetext={`${savedSets} of ${mandatorySets} planned sets saved`}
          value={Math.round(100 * savedSets / mandatorySets)}
        />
      ) : null}
      <div className="session-actions pt-1">{children}</div>
    </section>
  );
}
