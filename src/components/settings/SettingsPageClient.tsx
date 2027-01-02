"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  EyeOff,
  FileSpreadsheet,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Paintbrush,
  ShieldAlert,
  Smartphone,
  Sun,
  Target,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { signOut } from "@/actions/auth";
import {
  clearAllUserData,
  exportUserData,
  importUserData,
  updateUserProfile,
} from "@/actions/user";
import { exportWeightCSV } from "@/actions/weight";
import { useTheme, type ThemePreference } from "@/components/layout/ThemeProvider";
import { useAppSettings } from "@/components/settings/AppSettingsProvider";
import { Badge } from "@/components/ui/badge";
import { CopySyncButton } from "@/components/steps/CopySyncButton";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageTitle } from "@/components/ui/ledger";
import { ANDROID_DOWNLOAD, ANDROID_STEP_CONNECTION } from "@/lib/android-app";
import {
  normalizeGoalTargetDate,
  parseAppSettings,
  type DistanceUnit,
} from "@/lib/app-settings";
import {
  MAX_BACKUP_FILE_BYTES,
  analyzeBackupPayload,
  unwrapBackupEnvelope,
  type BackupPreview,
} from "@/lib/backup";
import { bindOfflineWorkoutAccount, clearOfflineWorkout } from "@/lib/offline-workout";
import {
  BODYWEIGHT_UNIT,
  WORKOUT_LOAD_UNIT,
  formatBodyweightConversion,
  inchesToCm,
} from "@/lib/units";
import { cn } from "@/lib/utils";

type StepSyncSummary = {
  paired: boolean;
  deviceLabel: string | null;
  pairedAt: string | null;
  lastSyncAt: string | null;
  startedOn: string | null;
  timezone: string;
} | null;

type SettingsPageClientProps = {
  profile: {
    email?: string | null;
    heightInches: number | null;
    startWeight: number | null;
    goalWeight: number | null;
    timezone: string;
  };
  stepSyncStatus?: StepSyncSummary;
};

type PendingImport = {
  fileName: string;
  json: string;
  localSettings: unknown;
  preview: BackupPreview;
};

type InlineFeedback = {
  type: "saved" | "error";
  message: string;
};

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  icon: typeof Sun;
}> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

const DISTANCE_OPTIONS: ReadonlyArray<{
  value: DistanceUnit;
  label: string;
}> = [
  { value: "mi", label: "Miles (mi)" },
  { value: "km", label: "Kilometers (km)" },
];

const JUMP_LINKS: ReadonlyArray<{ href: string; label: string }> = [
  { href: "#goals", label: "Goals & profile" },
  { href: "#appearance", label: "Appearance" },
  { href: "#sync", label: "Connected sync" },
  { href: "#data", label: "Data export" },
  { href: "#danger-zone", label: "Account & safety" },
];

function downloadTextFile(filename: string, text: string, mimeType: string) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function SettingsPageClient({
  profile,
  stepSyncStatus = null,
}: SettingsPageClientProps) {
  const idPrefix = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const goalDateInputRef = useRef<HTMLInputElement>(null);
  const savingProfileRef = useRef(false);

  const [isSaving, setIsSaving] = useState(false);
  const [profileStatus, setProfileStatus] = useState<InlineFeedback | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [activeExport, setActiveExport] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isClearOpen, setIsClearOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importConfirmation, setImportConfirmation] = useState("");

  const { settings, updateSettings, resetSettings } = useAppSettings();
  const { theme, setTheme } = useTheme();

  const [startWeightValue, setStartWeightValue] = useState(
    profile.startWeight != null ? String(profile.startWeight) : ""
  );
  const [goalWeightValue, setGoalWeightValue] = useState(
    profile.goalWeight != null ? String(profile.goalWeight) : ""
  );
  const [height, setHeight] = useState(profile.heightInches == null ? "" : String(inchesToCm(profile.heightInches)));
  const [zone, setZone] = useState(profile.timezone);
  const values = { startWeightValue, goalWeightValue, height, zone };
  const [savedProfile, setSavedProfile] = useState(values);
  const dirtyFields = [
    startWeightValue !== savedProfile.startWeightValue && "start weight",
    goalWeightValue !== savedProfile.goalWeightValue && "goal weight",
    height !== savedProfile.height && "height",
    zone !== savedProfile.zone && "timezone",
  ].filter(Boolean);
  const [stepGoalValue, setStepGoalValue] = useState(String(settings.stepGoal));
  const [stepGoalStatus, setStepGoalStatus] = useState<InlineFeedback | null>(null);
  const [goalDateValue, setGoalDateValue] = useState(settings.weightGoalTargetDate ?? "");
  const [goalDateStatus, setGoalDateStatus] = useState<InlineFeedback | null>(null);
  const [prefSavedNotice, setPrefSavedNotice] = useState<string | null>(null);

  const startWeightConversion = formatBodyweightConversion(startWeightValue);
  const goalWeightConversion = formatBodyweightConversion(goalWeightValue);

  useEffect(() => {
    setStepGoalValue(String(settings.stepGoal));
  }, [settings.stepGoal]);

  useEffect(() => {
    setGoalDateValue(settings.weightGoalTargetDate ?? "");
  }, [settings.weightGoalTargetDate]);

  async function handleProfileSave(formData: FormData) {
    if (savingProfileRef.current) return;
    savingProfileRef.current = true;
    setIsSaving(true);
    setProfileStatus(null);
    try {
      const result = await updateUserProfile(formData);
      if (result.error) {
        setProfileStatus({ type: "error", message: result.error });
        return;
      }
      setSavedProfile(values);
      setProfileStatus({ type: "saved", message: "Profile and bodyweight targets saved." });
      toast.success("Profile saved");
    } catch {
      setProfileStatus({
        type: "error",
        message:
          "Save could not be confirmed. Your changes are still here; check your connection and retry.",
      });
    } finally {
      setIsSaving(false);
      savingProfileRef.current = false;
    }
  }

  async function handleExportJson() {
    setIsExporting(true);
    setActiveExport("json");
    try {
      const result = await exportUserData();
      if ("error" in result && result.error) {
        toast.error(result.error);
        return;
      }

      const payload = JSON.stringify(
        {
          serverData: result.payload,
          localSettings: settings,
        },
        null,
        2
      );
      downloadTextFile(
        `athanor-backup-${new Date().toISOString().split("T")[0]}.json`,
        payload,
        "application/json"
      );
      toast.success("JSON backup exported");
    } catch {
      toast.error("Backup could not be exported. Check your connection and retry.");
    } finally {
      setIsExporting(false);
      setActiveExport(null);
    }
  }

  async function handleSingleCsvExport(kind: "workouts" | "steps" | "weight") {
    setIsExporting(true);
    setActiveExport(kind);
    try {
      if (kind === "weight") {
        const weightCsv = await exportWeightCSV();
        if (weightCsv.error) {
          toast.error(weightCsv.error);
          return;
        }
        downloadTextFile(
          `athanor-weight-${new Date().toISOString().slice(0, 10)}.csv`,
          weightCsv.csv,
          "text/csv;charset=utf-8;"
        );
        toast.success("Weigh-ins CSV exported");
        return;
      }

      const allData = await exportUserData();
      if ("error" in allData && allData.error) {
        toast.error(allData.error);
        return;
      }
      const csv = allData.csv;
      if (!csv) {
        toast.error("Export failed");
        return;
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      if (kind === "workouts") {
        downloadTextFile(
          `athanor-workouts-${todayStr}.csv`,
          csv.workouts,
          "text/csv;charset=utf-8;"
        );
        toast.success("Workouts CSV exported");
      } else {
        downloadTextFile(
          `athanor-steps-${todayStr}.csv`,
          csv.steps,
          "text/csv;charset=utf-8;"
        );
        toast.success("Steps CSV exported");
      }
    } catch {
      toast.error("CSV file could not be exported. Check your connection and retry.");
    } finally {
      setIsExporting(false);
      setActiveExport(null);
    }
  }

  async function handleExportCsv() {
    setIsExporting(true);
    setActiveExport("all-csv");
    try {
      const [allData, weightCsv] = await Promise.all([
        exportUserData(),
        exportWeightCSV(),
      ]);

      if ("error" in allData && allData.error) {
        toast.error(allData.error);
        return;
      }

      const csv = allData.csv;
      if (!csv) {
        toast.error("Export failed");
        return;
      }

      if (weightCsv.error) {
        toast.error(weightCsv.error);
        return;
      }

      downloadTextFile("athanor-weight.csv", weightCsv.csv, "text/csv;charset=utf-8;");
      downloadTextFile("athanor-steps.csv", csv.steps, "text/csv;charset=utf-8;");
      downloadTextFile("athanor-workouts.csv", csv.workouts, "text/csv;charset=utf-8;");
      downloadTextFile("athanor-nutrition.csv", csv.nutrition, "text/csv;charset=utf-8;");
      downloadTextFile("athanor-pain.csv", csv.pain, "text/csv;charset=utf-8;");
      toast.success("CSV exports downloaded");
    } catch {
      toast.error("CSV files could not be exported. Check your connection and retry.");
    } finally {
      setIsExporting(false);
      setActiveExport(null);
    }
  }

  async function handleImportFile(file: File) {
    setIsImporting(true);
    try {
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        toast.error(`Backup file must be smaller than ${formatBytes(MAX_BACKUP_FILE_BYTES)}`);
        return;
      }

      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const { payload, localSettings } = unwrapBackupEnvelope(parsed);
      const analysis = analyzeBackupPayload(payload);

      if (!analysis.valid) {
        toast.error(`Backup validation failed: ${analysis.errors.slice(0, 2).join(" ")}`);
        return;
      }

      setPendingImport({
        fileName: file.name,
        json: JSON.stringify(payload),
        localSettings,
        preview: analysis.preview,
      });
      setImportConfirmation("");
    } catch {
      toast.error("Import preview failed");
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleConfirmImport() {
    if (!pendingImport) {
      return;
    }
    if (importConfirmation !== "REPLACE") {
      toast.error("Type REPLACE to confirm the import.");
      return;
    }

    setIsImporting(true);
    try {
      const formData = new FormData();
      formData.set("json", pendingImport.json);
      const result = await importUserData(formData);
      if (result.error) {
        toast.error(result.error);
        return;
      }

      if (pendingImport.localSettings) {
        updateSettings((current) =>
          parseAppSettings(
            JSON.stringify({ ...current, ...toRecord(pendingImport.localSettings) })
          )
        );
      }

      toast.success("Backup imported");
      clearOfflineWorkout();
      setPendingImport(null);
      setImportConfirmation("");
    } catch {
      toast.error("Import could not be confirmed. Refresh and check your data before retrying.");
    } finally {
      setIsImporting(false);
    }
  }

  async function handleClearAllData() {
    if (isClearing) return;
    setIsClearing(true);
    try {
      const result = await clearAllUserData();
      if (result.error) {
        toast.error(result.error);
        return;
      }
      clearOfflineWorkout();
      resetSettings();
      setIsClearOpen(false);
      toast.success("All tracker data cleared");
    } catch {
      toast.error("Clear could not be confirmed. Refresh and check your data before retrying.");
    } finally {
      setIsClearing(false);
    }
  }

  function handleStepGoalSave() {
    const next = Number(stepGoalValue);
    if (
      !/^\d+$/.test(stepGoalValue.trim()) ||
      !Number.isInteger(next) ||
      next < 1000 ||
      next > 50000
    ) {
      setStepGoalStatus({
        type: "error",
        message: "Daily step goal must be between 1,000 and 50,000.",
      });
      return;
    }

    updateSettings((current) => ({
      ...current,
      stepGoal: next,
    }));
    setStepGoalValue(String(next));
    setStepGoalStatus({
      type: "saved",
      message: `Daily goal saved at ${next.toLocaleString()} steps.`,
    });
  }

  function handleGoalDateSave() {
    if (goalDateInputRef.current && !goalDateInputRef.current.validity.valid) {
      setGoalDateStatus({
        type: "error",
        message: "Enter a valid target date in YYYY-MM-DD format, such as 2027-10-22.",
      });
      return;
    }

    const normalizedDate = normalizeGoalTargetDate(goalDateValue);
    if (goalDateValue.trim() && !normalizedDate) {
      setGoalDateStatus({
        type: "error",
        message: "Enter a valid target date in YYYY-MM-DD format, such as 2027-10-22.",
      });
      return;
    }

    updateSettings((current) => ({
      ...current,
      weightGoalTargetDate: normalizedDate,
    }));
    setGoalDateValue(normalizedDate ?? "");
    setGoalDateStatus({
      type: "saved",
      message: normalizedDate
        ? `Goal target date saved for ${normalizedDate}.`
        : "Goal target date cleared.",
    });
  }

  function handleThemeChange(next: ThemePreference) {
    setTheme(next);
    const label =
      next === "light" ? "Light" : next === "dark" ? "Dark" : "System default";
    setPrefSavedNotice(`Theme set to ${label}.`);
  }

  function handleDistanceUnitChange(next: DistanceUnit) {
    updateSettings((current) => ({
      ...current,
      distanceUnit: next,
    }));
    setPrefSavedNotice(
      `Distance unit saved as ${next === "km" ? "kilometers" : "miles"}.`
    );
  }

  const lastSyncFormatted =
    stepSyncStatus?.paired && stepSyncStatus.lastSyncAt
      ? formatSyncTimestamp(stepSyncStatus.lastSyncAt, stepSyncStatus.timezone)
      : null;

  return (
    <>
      <PageTitle
        title="Settings"
        action={
          <Button asChild variant="secondary" size="sm">
            <Link href="/android">
              <Smartphone className="size-4 text-accent" aria-hidden />
              Android v1.3.1
            </Link>
          </Button>
        }
        className="mb-4"
      />

      <nav
        aria-label="Settings sections"
        className="mb-6 flex flex-wrap gap-1.5 border-b border-rule pb-4"
      >
        {JUMP_LINKS.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="inline-flex min-h-11 items-center rounded-control border border-rule bg-raised px-3 text-caption font-medium text-secondary transition-colors hover:border-rule-strong hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
          >
            {item.label}
          </a>
        ))}
      </nav>

      {/* Row 1: Bodyweight & Step Goals (7) + Appearance & Dashboard Preferences (5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <section
          id="goals"
          aria-labelledby={`${idPrefix}-goals-heading`}
          className="min-w-0 scroll-mt-24 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7"
        >
          <CardHeading
            id={`${idPrefix}-goals-heading`}
            icon={<Target className="size-4 text-accent" aria-hidden />}
            title="Bodyweight & step goals"
            meta="Profile & daily targets"
          />

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleProfileSave(new FormData(event.currentTarget));
            }}
            aria-busy={isSaving}
            className="space-y-4"
          >
            <fieldset disabled={isSaving} className="min-w-0 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Start weight (lb)" htmlFor="startWeight">
                  <Input
                    id="startWeight"
                    name="startWeight"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="50"
                    max="999"
                    value={startWeightValue}
                    onChange={(event) => {
                      setStartWeightValue(event.target.value);
                      setProfileStatus(null);
                    }}
                    placeholder="e.g. 220.0"
                    className="num h-12"
                  />
                  <p className="num min-h-5 text-caption text-tertiary whitespace-normal">
                    {startWeightConversion || "\u00A0"}
                  </p>
                </Field>

                <Field label="Goal weight (lb)" htmlFor="goalWeight">
                  <Input
                    id="goalWeight"
                    name="goalWeight"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="50"
                    max="999"
                    value={goalWeightValue}
                    onChange={(event) => {
                      setGoalWeightValue(event.target.value);
                      setProfileStatus(null);
                    }}
                    placeholder="e.g. 180.0"
                    className="num h-12"
                  />
                  <p className="num min-h-5 text-caption text-tertiary whitespace-normal">
                    {goalWeightConversion || "\u00A0"}
                  </p>
                </Field>

                <Field label="Height (cm)" htmlFor="heightCm">
                  <Input
                    id="heightCm"
                    name="heightCm"
                    type="number"
                    inputMode="decimal"
                    min="91"
                    max="244"
                    step="0.1"
                    placeholder="175"
                    value={height}
                    onChange={event => { setHeight(event.target.value); setProfileStatus(null); }}
                    className="num h-12"
                  />
                </Field>

                <Field label="Timezone (IANA)" htmlFor="timezone">
                  <Input
                    id="timezone"
                    name="timezone"
                    type="text"
                    value={zone}
                    onChange={event => { setZone(event.target.value); setProfileStatus(null); }}
                    placeholder="America/New_York"
                    className="h-12"
                  />
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="submit"
                  variant="primary"
                  className="h-12 w-full sm:w-auto"
                  disabled={isSaving}
                >
                  {isSaving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                  {isSaving ? "Saving…" : "Save profile"}
                </Button>
                {dirtyFields.length > 0 && !isSaving && (
                  <p role="status" className="min-w-0 text-caption font-medium text-accent">
                    Unsaved changes · {dirtyFields.join(", ")}
                  </p>
                )}
                {profileStatus ? (
                  <InlineStatusMessage
                    feedback={profileStatus}
                    className="min-w-0 flex-1"
                  />
                ) : null}
              </div>
            </fieldset>
          </form>

          {/* Browser-saved daily targets */}
          <div className="mt-6 space-y-4 border-t border-rule pt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-row font-semibold text-primary">Daily targets</h3>
              <span className="text-caption text-tertiary">Stored in this browser &amp; JSON backups</span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Daily step goal" htmlFor="stepGoal">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <Input
                    id="stepGoal"
                    type="number"
                    min="1000"
                    max="50000"
                    inputMode="numeric"
                    value={stepGoalValue}
                    className="num h-12"
                    aria-invalid={stepGoalStatus?.type === "error"}
                    aria-describedby={stepGoalStatus ? "stepGoalStatus" : undefined}
                    onChange={(event) => {
                      setStepGoalValue(event.target.value);
                      setStepGoalStatus(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        handleStepGoalSave();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleStepGoalSave}
                    className="h-12 shrink-0"
                  >
                    Save
                  </Button>
                </div>
                {stepGoalValue !== String(settings.stepGoal) && <p role="status" className="text-caption text-accent">Unsaved step goal</p>}
                {stepGoalStatus ? (
                  <InlineStatusMessage id="stepGoalStatus" feedback={stepGoalStatus} />
                ) : (
                  <p className="text-caption text-tertiary">Between 1,000 and 50,000 steps.</p>
                )}
              </Field>

              <Field label="Goal target date (optional)" htmlFor="goalDate">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <Input
                    id="goalDate"
                    ref={goalDateInputRef}
                    type="date"
                    value={goalDateValue}
                    className="num h-12"
                    aria-invalid={goalDateStatus?.type === "error"}
                    aria-describedby={goalDateStatus ? "goalDateStatus" : undefined}
                    onChange={(event) => {
                      setGoalDateValue(event.target.value);
                      setGoalDateStatus(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        handleGoalDateSave();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleGoalDateSave}
                    className="h-12 shrink-0"
                  >
                    Save
                  </Button>
                </div>
                {goalDateValue !== (settings.weightGoalTargetDate ?? "") && <p role="status" className="text-caption text-accent">Unsaved target date</p>}
                {goalDateStatus ? (
                  <InlineStatusMessage id="goalDateStatus" feedback={goalDateStatus} />
                ) : (
                  <p className="text-caption text-tertiary">
                    Leave empty to follow trend without a deadline.
                  </p>
                )}
              </Field>
            </div>
          </div>
        </section>

        <section
          id="appearance"
          aria-labelledby={`${idPrefix}-appearance-heading`}
          className="min-w-0 scroll-mt-24 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5"
        >
          <CardHeading
            id={`${idPrefix}-appearance-heading`}
            icon={<Paintbrush className="size-4 text-accent" aria-hidden />}
            title="Appearance & dashboard"
            meta="Display & privacy"
          />

          <div className="space-y-5">
            {/* Theme segmented pill control */}
            <div className="space-y-2">
              <span
                id={`${idPrefix}-theme-label`}
                className="block text-sm font-medium text-primary"
              >
                Theme
              </span>
              <div
                role="group"
                aria-labelledby={`${idPrefix}-theme-label`}
                className="grid grid-cols-3 gap-1 rounded-control border border-rule bg-sunken p-1"
              >
                {THEME_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const active = theme === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleThemeChange(option.value)}
                      className={cn(
                        "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control px-2 text-row font-medium transition-colors",
                        active
                          ? "bg-ink text-on-ink"
                          : "text-secondary hover:bg-row-hover hover:text-primary"
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-caption text-tertiary">
                Editorial paper light, warm obsidian dark, or match your device.
              </p>
            </div>

            {/* Distance unit segmented pill control */}
            <div className="space-y-2">
              <span
                id={`${idPrefix}-distance-label`}
                className="block text-sm font-medium text-primary"
              >
                Distance unit
              </span>
              <div
                role="group"
                aria-labelledby={`${idPrefix}-distance-label`}
                className="grid grid-cols-2 gap-1 rounded-control border border-rule bg-sunken p-1"
              >
                {DISTANCE_OPTIONS.map((option) => {
                  const active = settings.distanceUnit === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleDistanceUnitChange(option.value)}
                      className={cn(
                        "min-h-11 rounded-control px-3 text-row font-medium transition-colors",
                        active
                          ? "bg-ink text-on-ink"
                          : "text-secondary hover:bg-row-hover hover:text-primary"
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {prefSavedNotice ? (
              <InlineStatusMessage
                feedback={{ type: "saved", message: prefSavedNotice }}
              />
            ) : null}

            {/* Fixed ledger measurement units */}
            <div className="rounded-control border border-rule bg-sunken/70 p-3.5">
              <p className="text-caption font-medium text-tertiary">Ledger units</p>
              <dl className="mt-2.5 grid grid-cols-2 gap-3 border-t border-rule pt-2.5">
                <div className="min-w-0">
                  <dt className="text-caption text-tertiary">Bodyweight unit</dt>
                  <dd className="num mt-0.5 text-row font-medium text-primary whitespace-normal">
                    Pounds ({BODYWEIGHT_UNIT})
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-caption text-tertiary">Training load unit</dt>
                  <dd className="num mt-0.5 text-row font-medium text-primary whitespace-normal">
                    Kilograms ({WORKOUT_LOAD_UNIT})
                  </dd>
                </div>
              </dl>
            </div>

            {/* Dashboard visibility / privacy row */}
            <div className="border-t border-rule pt-4">
              <div className="flex min-h-11 items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-control border border-rule bg-sunken text-secondary">
                    <EyeOff className="size-4" aria-hidden />
                  </div>
                  <div className="min-w-0">
                    <p className="text-row font-medium text-primary">
                      Current weight on Dashboard
                    </p>
                    <p className="mt-0.5 text-caption text-secondary">
                      Bodyweight stays private on the Weight page.
                    </p>
                  </div>
                </div>
                <Badge variant="secondary" className="shrink-0">
                  Hidden
                </Badge>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Row 2: Connected Sync & Imports (6) + Portable Data Export (6) */}
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-12">
        <section
          id="sync"
          aria-labelledby={`${idPrefix}-sync-heading`}
          className="min-w-0 scroll-mt-24 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-6"
        >
          <CardHeading
            id={`${idPrefix}-sync-heading`}
            icon={<Smartphone className="size-4 text-accent" aria-hidden />}
            title="Connected sync & imports"
            badge={
              stepSyncStatus?.paired ? (
                <Badge variant="accent">Paired</Badge>
              ) : (
                <Badge variant="secondary">Not paired</Badge>
              )
            }
          />

          {/* Android Health Connect v1.3.1 */}
          <div className="rounded-control border border-rule bg-sunken/70 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-row font-semibold text-primary">
                  Android Health Connect
                </h3>
                <p className="mt-0.5 text-caption text-secondary">
                  Signed APK <span className="num font-medium text-primary">v1.3.1</span> · Automatic Samsung Health step sync
                </p>
              </div>
            </div>

            {stepSyncStatus?.paired ? (
              <dl className="mt-3.5 grid grid-cols-1 gap-2.5 border-t border-rule pt-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-caption text-tertiary">Paired device</dt>
                  <dd className="mt-0.5 truncate text-row font-medium text-primary">
                    {stepSyncStatus.deviceLabel || "Android phone"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-caption text-tertiary">Last upload</dt>
                  <dd className="num mt-0.5 text-row font-medium text-primary whitespace-normal">
                    {lastSyncFormatted || "Awaiting first upload"}
                  </dd>
                  <dd className="mt-1 text-caption text-secondary">{stepSyncStatus.timezone} · Paired since {stepSyncStatus.startedOn ?? "unknown"}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 border-t border-rule pt-3 text-caption text-secondary">
                Pair your Android phone once to sync daily Samsung Health totals automatically without sharing your password.
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild variant="primary" size="sm" className="min-h-11">
                <a href={ANDROID_DOWNLOAD} download="athanor.apk">
                  <Download className="size-4" aria-hidden />
                  Download APK v1.3.1
                </a>
              </Button>
              <Button asChild variant="secondary" size="sm" className="min-h-11">
                <Link href="/steps/connect">
                  {stepSyncStatus?.paired ? "Manage pairing" : "Pair phone"}
                </Link>
              </Button>
              <CopySyncButton label="Copy pairing link" />
              <CopySyncButton label="Copy APK link" path={ANDROID_DOWNLOAD} />
              <Button asChild variant="secondary" size="sm" className="min-h-11">
                <Link href="/android">
                  Install guide
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </Link>
              </Button>
              {stepSyncStatus?.paired ? (
                <Button asChild variant="ghost" size="sm" className="min-h-11">
                  <a href={ANDROID_STEP_CONNECTION}>Open on phone</a>
                </Button>
              ) : null}
            </div>
          </div>

          {/* CSV & Backup Imports */}
          <div className="mt-4 divide-y divide-rule rounded-control border border-rule bg-raised">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-start gap-3">
                <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-control border border-rule bg-sunken text-secondary">
                  <FileSpreadsheet className="size-4" aria-hidden />
                </div>
                <div className="min-w-0">
                  <p className="text-row font-medium text-primary">
                    CSV weigh-in &amp; scale import
                  </p>
                  <p className="mt-0.5 text-caption text-secondary">
                    Preview and import historical CSV exports (Google Sheets, scale logs, or Cronometer-style tables).
                  </p>
                </div>
              </div>
              <Button asChild variant="secondary" size="sm" className="min-h-11 shrink-0">
                <Link href="/weight/import">
                  <Upload className="size-4" aria-hidden />
                  Import CSV
                </Link>
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-start gap-3">
                <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-control border border-rule bg-sunken text-secondary">
                  <Upload className="size-4" aria-hidden />
                </div>
                <div className="min-w-0">
                  <p className="text-row font-medium text-primary">
                    Restore JSON backup
                  </p>
                  <p className="mt-0.5 text-caption text-secondary">
                    Validate counts and date ranges before replacing saved ledger data.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11 shrink-0"
                onClick={() => fileInputRef.current?.click()}
                disabled={isImporting}
              >
                {isImporting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Upload className="size-4" aria-hidden />
                )}
                Import JSON
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void handleImportFile(file);
                  }
                }}
              />
            </div>
          </div>
        </section>

        <section
          id="data"
          aria-labelledby={`${idPrefix}-data-heading`}
          className="min-w-0 scroll-mt-24 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-6"
        >
          <CardHeading
            id={`${idPrefix}-data-heading`}
            icon={<Download className="size-4 text-accent" aria-hidden />}
            title="Portable data export"
            meta="CSV & full JSON"
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <ExportTile
              title="Full JSON backup"
              description="Complete round-trip archive with workouts, weight, steps, check-ins, and browser preferences."
              actionLabel="Export JSON"
              variant="primary"
              busy={isExporting && activeExport === "json"}
              disabled={isExporting}
              onClick={handleExportJson}
            />
            <ExportTile
              title="Workouts CSV"
              description="Dated sessions, exercises, working & timed sets, loads (kg), reps, RPE, est. 1RM, volume, and notes."
              actionLabel="Workouts CSV"
              busy={isExporting && activeExport === "workouts"}
              disabled={isExporting}
              onClick={() => void handleSingleCsvExport("workouts")}
            />
            <ExportTile
              title="Steps CSV"
              description="Daily step totals alongside sleep hours, mood ratings, and daily notes."
              actionLabel="Steps CSV"
              busy={isExporting && activeExport === "steps"}
              disabled={isExporting}
              onClick={() => void handleSingleCsvExport("steps")}
            />
            <ExportTile
              title="Weigh-ins CSV"
              description="Scale log with dates, pounds, fasting/baseline tags, body fat %, and notes."
              actionLabel="Weigh-ins CSV"
              busy={isExporting && activeExport === "weight"}
              disabled={isExporting}
              onClick={() => void handleSingleCsvExport("weight")}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
            <p className="text-caption text-secondary">
              Download all 5 CSV tables (weight, steps, workouts, nutrition, pain).
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11 shrink-0"
              onClick={handleExportCsv}
              disabled={isExporting}
            >
              {isExporting && activeExport === "all-csv" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Download className="size-4" aria-hidden />
              )}
              Export all CSV files
            </Button>
          </div>
        </section>
      </div>

      {/* Row 3: Account & Data Safety */}
      <section
        id="danger-zone"
        aria-labelledby={`${idPrefix}-danger-heading`}
        className="mt-6 min-w-0 scroll-mt-24 rounded-panel border border-rule border-t-2 border-t-critical bg-raised p-5 sm:p-6"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-control border border-critical-line bg-critical-surface text-critical">
              <ShieldAlert className="size-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <h2 id={`${idPrefix}-danger-heading`} className="text-body font-semibold text-primary">
                Account &amp; data safety
              </h2>
              {profile.email ? (
                <p className="mt-0.5 text-caption text-secondary">
                  Signed in as <span className="font-medium text-primary">{profile.email}</span>
                </p>
              ) : null}
              <p className="mt-1 text-caption text-tertiary">
                Clearing tracker data permanently removes workouts, steps, weigh-ins, mobility, and check-ins while keeping your account intact.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <form
              action={signOut}
              onSubmit={() => bindOfflineWorkoutAccount(null)}
            >
              <Button type="submit" variant="secondary" className="min-h-11">
                <LogOut className="size-4" aria-hidden />
                Sign out
              </Button>
            </form>
            <Button
              type="button"
              variant="critical"
              className="min-h-11"
              onClick={() => setIsClearOpen(true)}
            >
              <Trash2 className="size-4" aria-hidden />
              Clear all tracker data
            </Button>
          </div>
        </div>
      </section>

      {/* Destructive Import Preview Dialog */}
      <Dialog
        open={!!pendingImport}
        onOpenChange={(open) => !open && !isImporting && setPendingImport(null)}
      >
        <DialogContent showCloseButton={!isImporting}>
          <DialogHeader>
            <DialogTitle>Preview destructive import</DialogTitle>
            <DialogDescription>
              This backup will replace existing tracker data after confirmation. Review the counts before continuing.
            </DialogDescription>
          </DialogHeader>
          {pendingImport ? (
            <div className="space-y-4">
              <div className="rounded-control border border-rule bg-sunken px-3.5 py-3 text-row text-secondary">
                <p className="font-semibold text-primary">{pendingImport.fileName}</p>
                <p className="num mt-1 text-caption text-secondary whitespace-normal">
                  Version {pendingImport.preview.version ?? "unknown"} ·{" "}
                  {pendingImport.preview.exportedAt
                    ? new Date(pendingImport.preview.exportedAt).toLocaleString()
                    : "export date unavailable"}
                </p>
                <p className="num mt-1 text-caption text-secondary whitespace-normal">
                  Date range:{" "}
                  {pendingImport.preview.dateRange
                    ? `${pendingImport.preview.dateRange.start} to ${pendingImport.preview.dateRange.end}`
                    : "no dated records"}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-sm sm:grid-cols-3">
                <ImportCount label="Weight" value={pendingImport.preview.counts.weightEntries} />
                <ImportCount label="Steps" value={pendingImport.preview.counts.dailyLogs} />
                <ImportCount
                  label="Training sessions"
                  value={pendingImport.preview.counts.workoutSessions}
                />
                <ImportCount label="Mobility" value={pendingImport.preview.counts.mobilityLogs} />
                <ImportCount label="Nutrition" value={pendingImport.preview.counts.nutritionDays} />
                <ImportCount label="Saved foods" value={pendingImport.preview.counts.savedFoods} />
                <ImportCount
                  label="Pain check-ins"
                  value={pendingImport.preview.counts.painCheckIns}
                />
                <ImportCount
                  label="Recovery check-ins"
                  value={pendingImport.preview.counts.recoveryCheckIns}
                />
                <ImportCount
                  label="Supplements"
                  value={pendingImport.preview.counts.supplementEntries}
                />
              </div>

              <div className="rounded-control border-l-2 border-critical-line bg-critical-surface px-3 py-2.5 text-row text-critical">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <p>
                    This import replaces saved tracker data, including workouts, steps, weight, mobility, check-ins, supplements, nutrition records, and progress photos.
                  </p>
                </div>
              </div>

              <Field label="Type REPLACE to import" htmlFor="import-confirmation">
                <Input
                  id="import-confirmation"
                  value={importConfirmation}
                  onChange={(event) => setImportConfirmation(event.target.value)}
                  className="h-12"
                  autoComplete="off"
                />
              </Field>
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => setPendingImport(null)}
              disabled={isImporting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="critical"
              className="min-h-11"
              onClick={handleConfirmImport}
              disabled={isImporting || importConfirmation !== "REPLACE"}
            >
              {isImporting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Upload className="size-4" aria-hidden />
              )}
              Replace and import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Clear All Confirmation Dialog */}
      <Dialog open={isClearOpen} onOpenChange={(open) => !isClearing && setIsClearOpen(open)}>
        <DialogContent showCloseButton={!isClearing}>
          <DialogHeader>
            <DialogTitle>Clear all data?</DialogTitle>
            <DialogDescription>
              This deletes steps, weight entries, training sessions, mobility logs, nutrition records, and saved items. Your account stays intact.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => setIsClearOpen(false)}
              disabled={isClearing}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="critical"
              className="min-h-11"
              onClick={handleClearAllData}
              disabled={isClearing}
            >
              {isClearing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Clear everything
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CardHeading({
  id,
  icon,
  title,
  meta,
  badge,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  meta?: string;
  badge?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-control border border-rule bg-sunken">
          {icon}
        </span>
        <h2 id={id} className="truncate text-body font-semibold text-primary">
          {title}
        </h2>
      </div>
      {badge ? badge : meta ? <span className="text-caption text-tertiary">{meta}</span> : null}
    </div>
  );
}

function ExportTile({
  title,
  description,
  actionLabel,
  variant = "secondary",
  busy,
  disabled,
  onClick,
}: {
  title: string;
  description: string;
  actionLabel: string;
  variant?: "primary" | "secondary";
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-3 rounded-control border border-rule bg-sunken/50 p-3.5">
      <div className="min-w-0">
        <h3 className="text-row font-semibold text-primary">{title}</h3>
        <p className="mt-1 text-caption text-secondary">{description}</p>
      </div>
      <Button
        type="button"
        variant={variant}
        size="sm"
        className="min-h-11 w-full justify-center"
        onClick={onClick}
        disabled={disabled}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Download className="size-4" aria-hidden />
        )}
        {actionLabel}
      </Button>
    </div>
  );
}

function InlineStatusMessage({
  id,
  feedback,
  className,
}: {
  id?: string;
  feedback: InlineFeedback;
  className?: string;
}) {
  return (
    <p
      id={id}
      role={feedback.type === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-control border-l-2 px-3 py-2 text-caption",
        feedback.type === "error"
          ? "border-critical-line bg-critical-surface text-critical"
          : "border-accent-line bg-accent-subtle text-accent",
        className
      )}
    >
      {feedback.type === "saved" ? (
        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      ) : (
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      )}
      <span>{feedback.message}</span>
    </p>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function ImportCount({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0 border-t border-rule pt-2.5">
      <p className="text-caption text-tertiary">{label}</p>
      <p className="num num-left mt-1 text-data-md font-medium text-primary">
        {value.toLocaleString()}
      </p>
    </div>
  );
}

function formatSyncTimestamp(iso: string, timezone: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      timeZone: timezone,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) {
    return `${Math.round(bytes / (1024 * 1024))} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function toRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
