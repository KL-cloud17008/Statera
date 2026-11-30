import { addDaysToDateString, getTodayDateString } from "@/lib/dates";

export const STALE_STEP_SYNC_HOURS = 24;
export const STALE_STEP_SYNC_MS = STALE_STEP_SYNC_HOURS * 60 * 60 * 1000;

export type StepDayProvenance = "auto" | "manual";

export type StepSyncOverview = {
  paired: boolean;
  sourceLabel: string;
  deviceLabel: string | null;
  timezone: string;
  startedOn: string | null;
  pairedAt: string | null;
  lastSyncAt: string | null;
  relativeSyncLabel: string;
  isStale: boolean;
  todayDate: string;
  yesterdayDate: string;
  todayStatus: "auto" | "manual" | "pending";
  yesterdayStatus: "auto" | "manual" | "before-pairing" | "missing";
  upToDate: boolean;
  provenanceByDate: Record<string, StepDayProvenance>;
  syncFloorByDate: Record<string, number | null>;
};

export function formatRelativeSyncTime(lastSyncAt: string | null, nowMs = Date.now()): string {
  if (!lastSyncAt) return "Awaiting first background upload";
  const parsed = Date.parse(lastSyncAt);
  if (!Number.isFinite(parsed)) return "Awaiting first background upload";
  const diffMs = Math.max(0, nowMs - parsed);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Synced just now";
  if (mins < 60) return `Synced ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Synced ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Synced ${days}d ago`;
}

export function evaluateAutoSyncReadiness(input: {
  paired: boolean;
  deviceLabel: string | null;
  timezone: string;
  startedOn: string | null;
  pairedAt: string | null;
  lastSyncAt: string | null;
  entriesByDate: Record<string, number | null | undefined>;
  recordsByDate: Record<string, { lastSteps: number | null; blocked: boolean } | undefined>;
  now?: Date;
}): StepSyncOverview {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const todayDate = getTodayDateString(input.timezone);
  const yesterdayDate = addDaysToDateString(todayDate, -1);

  const provenanceByDate: Record<string, StepDayProvenance> = {};
  const syncFloorByDate: Record<string, number | null> = {};

  for (const [date, steps] of Object.entries(input.entriesByDate)) {
    if (steps == null) continue;
    const rec = input.recordsByDate[date];
    if (rec && !rec.blocked && rec.lastSteps != null && rec.lastSteps === steps) {
      provenanceByDate[date] = "auto";
    } else {
      provenanceByDate[date] = "manual";
    }
    syncFloorByDate[date] = rec?.lastSteps ?? null;
  }

  for (const [date, rec] of Object.entries(input.recordsByDate)) {
    if (!rec) continue;
    if (!(date in syncFloorByDate)) {
      syncFloorByDate[date] = rec.lastSteps ?? null;
    }
    if (rec.blocked && !(date in provenanceByDate)) {
      provenanceByDate[date] = "manual";
    }
  }

  const todayHasSteps = input.entriesByDate[todayDate] != null;
  const todayRec = input.recordsByDate[todayDate];
  const todayStatus: StepSyncOverview["todayStatus"] = todayHasSteps
    ? provenanceByDate[todayDate] ?? "manual"
    : todayRec?.blocked
      ? "manual"
      : "pending";

  const beforePairing = Boolean(input.startedOn && yesterdayDate < input.startedOn);
  const yesterdayHasSteps = input.entriesByDate[yesterdayDate] != null;
  const yesterdayRec = input.recordsByDate[yesterdayDate];
  const yesterdayStatus: StepSyncOverview["yesterdayStatus"] = beforePairing
    ? "before-pairing"
    : yesterdayHasSteps
      ? provenanceByDate[yesterdayDate] ?? "manual"
      : yesterdayRec?.blocked
        ? "manual"
        : "missing";

  const lastSyncMs = input.lastSyncAt ? Date.parse(input.lastSyncAt) : NaN;
  const pairedMs = input.pairedAt ? Date.parse(input.pairedAt) : NaN;
  const isStale = Boolean(
    input.paired &&
      (Number.isFinite(lastSyncMs)
        ? nowMs - lastSyncMs > STALE_STEP_SYNC_MS
        : Number.isFinite(pairedMs) && nowMs - pairedMs > STALE_STEP_SYNC_MS)
  );

  const upToDate = Boolean(
    input.paired &&
      !isStale &&
      (todayStatus === "auto" || todayStatus === "manual") &&
      (yesterdayStatus === "auto" || yesterdayStatus === "manual" || yesterdayStatus === "before-pairing")
  );

  return {
    paired: input.paired,
    sourceLabel: "Samsung Health via Health Connect",
    deviceLabel: input.deviceLabel,
    timezone: input.timezone,
    startedOn: input.startedOn,
    pairedAt: input.pairedAt,
    lastSyncAt: input.lastSyncAt,
    relativeSyncLabel: input.paired ? formatRelativeSyncTime(input.lastSyncAt, nowMs) : "Not paired",
    isStale,
    todayDate,
    yesterdayDate,
    todayStatus,
    yesterdayStatus,
    upToDate,
    provenanceByDate,
    syncFloorByDate,
  };
}
