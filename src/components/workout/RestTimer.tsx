"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Bell, BellOff, RotateCcw, Timer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  parseRestState,
  readWorkoutStorage,
  restSecondsRemaining,
  restStorageKey,
  startSessionRest,
  subscribeWorkoutStorage,
  writeWorkoutStorage,
} from "@/lib/workout-entry-state";

export const REST_CUE_SETTING = "athanor:rest-cues";
export const REST_AUTOSTART_SETTING = "athanor:rest-autostart";

function playCompletionChime() {
  try {
    const AudioCtx =
      typeof window !== "undefined"
        ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.34);
    window.setTimeout(() => { void ctx.close().catch(() => {}); }, 450);
  } catch {
    // Web Audio may be blocked before user gesture; vibration & toast still fire.
  }
}

export function RestTimer({ defaultSeconds = 90, sessionId = "preview" }: { defaultSeconds?: number; sessionId?: string }) {
  const key = restStorageKey(sessionId);
  const raw = useSyncExternalStore(subscribeWorkoutStorage, () => readWorkoutStorage(key), () => null);
  const cuesOn = useSyncExternalStore(subscribeWorkoutStorage, () => readWorkoutStorage(REST_CUE_SETTING) !== "off", () => true);
  const autoStartOn = useSyncExternalStore(subscribeWorkoutStorage, () => readWorkoutStorage(REST_AUTOSTART_SETTING) !== "off", () => true);
  const state = parseRestState(raw) ?? { duration: defaultSeconds, deadline: null };
  const [now, setNow] = useState(() => Date.now());
  const hasAlerted = useRef<number | null>(null);
  const remaining = restSecondsRemaining(state, now);
  const finished = state.deadline !== null && remaining === 0;
  const running = state.deadline !== null && !finished;

  useEffect(() => {
    if (state.deadline === null) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 250);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [state.deadline]);

  useEffect(() => {
    if (!finished || state.deadline === null || state.deadline === hasAlerted.current || document.visibilityState !== "visible") return;
    hasAlerted.current = state.deadline;
    const cueKey = `${key}:alerted`;
    if (readWorkoutStorage(cueKey) === String(state.deadline)) return;
    writeWorkoutStorage(cueKey, String(state.deadline));
    if (!cuesOn) return;
    navigator.vibrate?.(80);
    playCompletionChime();
    toast.success("Rest complete", { id: `rest-${sessionId}`, duration: 3000 });
  }, [finished, state.deadline, now, key, cuesOn, sessionId]);

  function adjust(delta: number) {
    const next =
      state.deadline !== null && !finished
        ? { ...state, deadline: Math.max(Date.now() + 1000, state.deadline + delta * 1000) }
        : { duration: Math.max(15, state.duration + delta), deadline: null };
    writeWorkoutStorage(key, JSON.stringify(next));
    setNow(Date.now());
  }

  return (
    <div className="space-y-2 border-t border-rule pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Timer className="size-4 text-tertiary" />
          <span className="text-caption text-secondary">Rest</span>
          <span
            role="timer"
            aria-label={finished ? "Rest complete" : `${remaining} seconds remaining`}
            className={cn("min-w-14 text-xl font-medium tabular-nums", finished ? "text-accent" : "text-primary")}
          >
            {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            className="min-h-12 min-w-12 px-2"
            aria-label="Rest alerts"
            aria-pressed={cuesOn}
            title={cuesOn ? "Rest alerts & chime on" : "Rest alerts off"}
            onClick={() => writeWorkoutStorage(REST_CUE_SETTING, cuesOn ? "off" : "on")}
          >
            {cuesOn ? <Bell className="size-4" /> : <BellOff className="size-4" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-12 min-w-12 px-2 tabular-nums"
            onClick={() => adjust(-15)}
            aria-label="Reduce rest by 15 seconds"
            disabled={!running && state.duration <= 15}
          >
            −15
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-12 min-w-12 px-2 tabular-nums"
            onClick={() => adjust(15)}
            aria-label="Increase rest by 15 seconds"
          >
            +15
          </Button>
          {running ? (
            <Button
              type="button"
              variant="ghost"
              className="min-h-12 min-w-10 px-2"
              aria-label="Reset rest countdown"
              title="Reset countdown"
              onClick={() => {
                startSessionRest(sessionId, defaultSeconds);
                setNow(Date.now());
              }}
            >
              <RotateCcw className="size-4" />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            className="min-h-12 min-w-16"
            onClick={() => {
              if (running) writeWorkoutStorage(key, JSON.stringify({ duration: defaultSeconds, deadline: null }));
              else startSessionRest(sessionId, finished ? defaultSeconds : state.duration);
              setNow(Date.now());
            }}
          >
            {running ? "Skip" : finished ? "Restart" : "Start"}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-tertiary">
        {finished ? <p role="status" className="font-medium text-accent">Rest complete</p> : <span>Programmed: {defaultSeconds}s</span>}
        <button
          type="button"
          aria-pressed={autoStartOn}
          onClick={() => writeWorkoutStorage(REST_AUTOSTART_SETTING, autoStartOn ? "off" : "on")}
          className="inline-flex min-h-touch items-center gap-1.5 rounded-control px-1.5 text-caption text-secondary hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className={cn("size-2 rounded-pill", autoStartOn ? "bg-accent" : "bg-rule-strong")} aria-hidden />
          Auto-start {autoStartOn ? "on" : "off"}
        </button>
      </div>
    </div>
  );
}
