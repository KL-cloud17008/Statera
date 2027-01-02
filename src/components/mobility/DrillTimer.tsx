"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { parseDrillDuration } from "@/lib/drill-timer";

type Interval = { seconds: number; side: number; deadline: number; left: number };

export function DrillTimer({ dose, onDone }: { dose: string; onDone: () => void }) {
  const { seconds, bilateral } = parseDrillDuration(dose);
  const [timer, setTimer] = useState<Interval | null>(null);
  const deadline = timer?.deadline;
  useEffect(() => {
    if (!deadline) return;
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTimer(current => current && current.deadline === deadline && current.left !== left
        ? { ...current, left, deadline: left ? deadline : 0 } : current);
    }, 250);
    return () => window.clearInterval(id);
  }, [deadline]);

  function start(now: number, duration: number, side = 1) {
    setTimer({ seconds: duration, side, left: duration, deadline: now + duration * 1000 });
  }

  const switchSide = timer?.left === 0 && bilateral && timer.side === 1;
  const button = "min-h-11 min-w-11 rounded-control px-2 text-caption font-medium text-accent hover:bg-accent-subtle";
  return (
    <div className="mt-3 flex min-w-0 flex-wrap items-center gap-1 rounded-control bg-sunken/60 px-2 text-caption">
      {!timer ? (
        <>
          <Timer className="size-4 text-secondary" aria-label="Start hold timer" />
          {[...new Set([seconds, 30, 45, 60])].map(duration => (
            <button type="button" key={duration} className={button + " num first-of-type:bg-accent-subtle"}
              onClick={() => start(Date.now(), duration)}>{duration}s</button>
          ))}
        </>
      ) : (
        <>
          <span role="status" className="min-w-0 flex-1 font-medium text-primary">
            {switchSide ? "Switch sides" : timer.left === 0 ? "Hold complete" : bilateral ? `Side ${timer.side}` : "Hold"}
          </span>
          {timer.left ? (
            <>
              <span className="num font-semibold">{timer.left}s</span>
              <button type="button" className={button}
                onClick={() => setTimer({ ...timer, deadline: deadline ? 0 : Date.now() + timer.left * 1000 })}>
                {deadline ? "Pause" : "Resume"}
              </button>
            </>
          ) : switchSide ? (
            <button type="button" className={button} onClick={() => start(Date.now(), timer.seconds, 2)}>Start side 2</button>
          ) : (
            <button type="button" className={button} onClick={onDone}>Check off</button>
          )}
          <button type="button" className={button} onClick={() => setTimer(null)}>Reset</button>
        </>
      )}
    </div>
  );
}
