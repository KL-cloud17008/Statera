"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, RotateCcw, SkipForward, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  parseRestState,
  readWorkoutStorage,
  restSecondsRemaining,
  startSessionRest,
  subscribeWorkoutStorage,
  writeWorkoutStorage,
} from "@/lib/workout-entry-state";
import type { OpenSessionIndicator } from "@/components/layout/DesktopSidebar";
import { cn } from "@/lib/utils";

function findActiveRestSnapshot(sessionId?: string): string {
  if (typeof window === "undefined") return "";
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith("athanor:rest:") || key.endsWith(":alerted")) continue;
      const storedId = decodeURIComponent(key.slice("athanor:rest:".length));
      if (sessionId && storedId !== sessionId) continue;
      const raw = readWorkoutStorage(key);
      const parsed = parseRestState(raw);
      if (parsed && parsed.deadline !== null) {
        return JSON.stringify({ key, sessionId: storedId, ...parsed });
      }
    }
  } catch {
    // Storage unavailable
  }
  return "";
}

export function PersistentRestDock({ activeSession = null }: { activeSession?: OpenSessionIndicator }) {
  const pathname = usePathname();
  const snapshotRaw = useSyncExternalStore(subscribeWorkoutStorage, () => findActiveRestSnapshot(activeSession?.id), () => "");
  const [now, setNow] = useState(() => Date.now());
  const baseTitleRef = useRef<string | null>(null);

  const active = snapshotRaw
    ? (JSON.parse(snapshotRaw) as { key: string; sessionId: string; duration: number; deadline: number })
    : null;
  const remaining = active ? restSecondsRemaining({ duration: active.duration, deadline: active.deadline }, now) : 0;
  const justFinished = Boolean(active && remaining === 0 && now - active.deadline < 8000);
  const visible = Boolean(active && (remaining > 0 || justFinished));

  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 500);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active?.deadline, active]);

  // Live desktop browser tab title countdown (`1:15 · Athanor`)
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (active && remaining > 0) {
      if (baseTitleRef.current === null || /^\d+:\d{2} · /.test(baseTitleRef.current)) {
        const stripped = document.title.replace(/^\d+:\d{2} · /, "");
        baseTitleRef.current = stripped || "Athanor";
      }
      const formatted = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
      document.title = `${formatted} · ${baseTitleRef.current}`;
    } else if (baseTitleRef.current !== null) {
      document.title = baseTitleRef.current;
      baseTitleRef.current = null;
    }
  }, [active, remaining]);

  useEffect(() => {
    return () => {
      if (typeof document !== "undefined" && baseTitleRef.current !== null) {
        document.title = baseTitleRef.current;
      }
    };
  }, []);

  const onWorkoutPage = pathname === "/workout" || pathname === "/offline-workout";
  if (!visible || !active || onWorkoutPage) return null;

  const formatted = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;

  function adjust(delta: number) {
    if (!active) return;
    const nextDeadline = Math.max(Date.now() + 1000, active.deadline + delta * 1000);
    writeWorkoutStorage(active.key, JSON.stringify({ duration: active.duration, deadline: nextDeadline }));
    setNow(Date.now());
  }

  function skipRest() {
    if (!active) return;
    writeWorkoutStorage(active.key, JSON.stringify({ duration: active.duration, deadline: null }));
    setNow(Date.now());
  }

  function resetRest() {
    if (!active) return;
    startSessionRest(active.sessionId, active.duration);
    setNow(Date.now());
  }

  return (
    <aside
      aria-label="Active rest timer"
      data-tone="training"
      className={cn(
        "fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-1 rounded-panel border border-rule-strong bg-overlay px-3.5 py-2.5 shadow-overlay md:inset-x-auto md:right-6 md:bottom-6 md:gap-3"
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <Timer className={cn("hidden size-4 shrink-0 sm:block", remaining === 0 ? "text-accent" : "text-tertiary")} aria-hidden />
        <div className="min-w-0 leading-tight">
          <span className="hidden sm:block text-[11px] font-semibold uppercase tracking-wider text-tertiary">
            {remaining === 0 ? "Rest complete" : "Rest timer"}
          </span>
          <span className={cn("num text-lg font-semibold tabular-nums", remaining === 0 ? "text-accent" : "text-primary")}>
            {formatted}
          </span>
        </div>
      </div>

      <div className="flex min-w-0 items-center gap-1">
        {remaining > 0 ? (
          <>
            <Button type="button" variant="ghost" size="sm" className="min-h-11 min-w-11 px-2 tabular-nums text-caption" onClick={() => adjust(-15)} aria-label="Subtract 15 seconds">
              −15s
            </Button>
            <Button type="button" variant="ghost" size="sm" className="min-h-11 min-w-11 px-2 tabular-nums text-caption" onClick={() => adjust(30)} aria-label="Add 30 seconds">
              +30s
            </Button>
          </>
        ) : null}
        <Button type="button" variant="ghost" size="sm" className="min-h-11 min-w-11 px-2 text-caption" onClick={resetRest} aria-label="Reset rest timer" title="Reset rest timer">
          <RotateCcw className="size-3.5" />
        </Button>
        <Button type="button" variant="secondary" size="sm" className="min-h-11 px-2.5 text-caption" onClick={skipRest} aria-label="Skip rest timer">
          <SkipForward className="size-3.5" />
          {remaining === 0 ? "Dismiss" : "Skip"}
        </Button>
        {!onWorkoutPage ? (
          <Button asChild variant="primary" size="sm" className="hidden min-h-11 px-3 text-caption md:inline-flex">
            <Link href="/workout">
              {activeSession ? "Session" : "Training"}
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        ) : null}
      </div>
    </aside>
  );
}
