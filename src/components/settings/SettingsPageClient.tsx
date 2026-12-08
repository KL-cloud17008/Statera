"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Paintbrush,
  ShieldAlert,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import {
  clearAllUserData,
  exportUserData,
  importUserData,
  updateUserProfile,
} from "@/actions/user";
import { exportWeightCSV } from "@/actions/weight";
import { useAppSettings } from "@/components/settings/AppSettingsProvider";
import { useTheme, type ThemePreference } from "@/components/layout/ThemeProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageTitle } from "@/components/ui/ledger";
import { MAX_BACKUP_FILE_BYTES, analyzeBackupPayload, unwrapBackupEnvelope, type BackupPreview } from "@/lib/backup";
import { normalizeGoalTargetDate, parseAppSettings } from "@/lib/app-settings";
import { clearOfflineWorkout } from "@/lib/offline-workout";
import { BODYWEIGHT_UNIT, WORKOUT_LOAD_UNIT, formatBodyweightConversion, inchesToCm } from "@/lib/units";

type SettingsPageClientProps = {
  profile: {
    heightInches: number | null;
    startWeight: number | null;
    goalWeight: number | null;
    timezone: string;
  };
};

type PendingImport = {
  fileName: string;
  json: string;
  localSettings: unknown;
  preview: BackupPreview;
};

function downloadTextFile(filename: string, text: string, mimeType: string) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function SettingsPageClient({ profile }: SettingsPageClientProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const goalDateInputRef = useRef<HTMLInputElement>(null);
  const [isSaving, setIsSaving] = useState(false);
  const savingProfileRef = useRef(false);
  const [profileStatus, setProfileStatus] = useState<{ type: "saved" | "error"; message: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isClearOpen, setIsClearOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importConfirmation, setImportConfirmation] = useState("");
  const { settings, updateSettings, resetSettings } = useAppSettings();
  const { theme, setTheme } = useTheme();
  const [startWeightValue, setStartWeightValue] = useState(profile.startWeight != null ? String(profile.startWeight) : "");
  const [goalWeightValue, setGoalWeightValue] = useState(profile.goalWeight != null ? String(profile.goalWeight) : "");
  const [stepGoalValue, setStepGoalValue] = useState(String(settings.stepGoal));
  const [stepGoalStatus, setStepGoalStatus] = useState<{
    type: "saved" | "error";
    message: string;
  } | null>(null);
  const [goalDateValue, setGoalDateValue] = useState(settings.weightGoalTargetDate ?? "");
  const [goalDateStatus, setGoalDateStatus] = useState<{
    type: "saved" | "error";
    message: string;
  } | null>(null);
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
      setProfileStatus({ type: "saved", message: "Profile saved" });
      toast.success("Profile saved");
    } catch {
      setProfileStatus({ type: "error", message: "Save could not be confirmed. Your changes are still here; check your connection and retry." });
    } finally {
      setIsSaving(false);
      savingProfileRef.current = false;
    }
  }

  async function handleExportJson() {
    setIsExporting(true);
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
    }
  }

  async function handleSingleCsvExport(kind: "workouts" | "steps" | "weight") {
    setIsExporting(true);
    try {
      if (kind === "weight") {
        const weightCsv = await exportWeightCSV();
        if (weightCsv.error) {
          toast.error(weightCsv.error);
          return;
        }
        downloadTextFile(`athanor-weight-${new Date().toISOString().slice(0, 10)}.csv`, weightCsv.csv, "text/csv;charset=utf-8;");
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
        downloadTextFile(`athanor-workouts-${todayStr}.csv`, csv.workouts, "text/csv;charset=utf-8;");
        toast.success("Workouts CSV exported");
      } else {
        downloadTextFile(`athanor-steps-${todayStr}.csv`, csv.steps, "text/csv;charset=utf-8;");
        toast.success("Steps CSV exported");
      }
    } catch {
      toast.error("CSV file could not be exported. Check your connection and retry.");
    } finally {
      setIsExporting(false);
    }
  }

  async function handleExportCsv() {
    setIsExporting(true);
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
          parseAppSettings(JSON.stringify({ ...current, ...toRecord(pendingImport.localSettings) }))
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
      if (result.error) { toast.error(result.error); return; }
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
    if (!/^\d+$/.test(stepGoalValue.trim()) || !Number.isInteger(next) || next < 1000 || next > 50000) {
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

  return (
    <>
      <PageTitle
        title="Settings"
        action={<Button asChild variant="secondary" size="sm"><Link href="/android">Android app</Link></Button>}
        className="mb-6"
      />

      <nav aria-label="Settings sections" className="page-jump-index mb-6"><a href="#profile">Profile</a><a href="#targets">Targets & units</a><a href="#data">Backups</a><a href="#danger-zone">Data removal</a></nav>

      <Card id="profile" className="mb-6 settings-panel">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-control bg-sunken text-secondary">
              <UserRound className="h-5 w-5" />
            </div>
            <CardTitle>Profile</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => { event.preventDefault(); void handleProfileSave(new FormData(event.currentTarget)); }} aria-busy={isSaving}>
          <fieldset disabled={isSaving} className="grid min-w-0 gap-4 md:grid-cols-2">
            <Field label="Height (cm)" htmlFor="heightCm">
              <Input id="heightCm" name="heightCm" type="number" inputMode="decimal" min="91" max="244" step="0.1" placeholder="175" defaultValue={profile.heightInches != null ? inchesToCm(profile.heightInches) : ""} className="h-12" />
            </Field>
            <Field label="Timezone" htmlFor="timezone">
              <Input id="timezone" name="timezone" type="text" defaultValue={profile.timezone} className="h-12" />
            </Field>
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
                onChange={(event) => setStartWeightValue(event.target.value)}
                className="h-12"
              />
              {startWeightConversion ? (
                <p className="text-caption text-tertiary">{startWeightConversion}</p>
              ) : null}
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
                onChange={(event) => setGoalWeightValue(event.target.value)}
                className="h-12"
              />
              {goalWeightConversion ? (
                <p className="text-caption text-tertiary">{goalWeightConversion}</p>
              ) : null}
            </Field>
            <div className="md:col-span-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {isSaving ? "Saving…" : "Save profile"}
              </Button>
            </div>
          </fieldset>
          {profileStatus ? <p role={profileStatus.type === "error" ? "alert" : "status"} className={`mt-3 text-sm ${profileStatus.type === "error" ? "text-critical" : "text-accent"}`}>{profileStatus.message}</p> : null}
          </form>
        </CardContent>
      </Card>

      <Card id="targets" className="mb-6 settings-panel">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-control bg-sunken text-secondary">
              <Paintbrush className="h-5 w-5" />
            </div>
            <CardTitle>Targets & units</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
            <div className="rounded-control bg-sunken px-3 py-2.5 text-row text-secondary">
              Saved on this browser. Include a JSON backup to transfer these preferences to another device.
            </div>
            <Field label="Daily step goal" htmlFor="stepGoal">
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Input
                  id="stepGoal"
                  type="number"
                  min="1000"
                  max="50000"
                  inputMode="numeric"
                  value={stepGoalValue}
                  className="h-12"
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
                <Button type="button" variant="secondary" onClick={handleStepGoalSave} className="h-12">
                  Save goal
                </Button>
              </div>
              {stepGoalStatus ? (
                <p
                  id="stepGoalStatus"
                  role={stepGoalStatus.type === "error" ? "alert" : "status"}
                  className={`flex items-start gap-2 rounded-control border-l-2 px-3 py-2 text-caption ${stepGoalStatus.type === "error" ? "border-critical-line bg-critical-surface text-critical" : "border-accent-line bg-accent-subtle text-accent"}`}
                >
                  {stepGoalStatus.type === "saved" ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : null}
                  <span>{stepGoalStatus.message}</span>
                </p>
              ) : null}
            </Field>
            <Field label="Goal target date (optional)" htmlFor="goalDate">
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Input
                  id="goalDate"
                  ref={goalDateInputRef}
                  type="date"
                  value={goalDateValue}
                  className="h-12"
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
                <Button type="button" variant="secondary" onClick={handleGoalDateSave} className="h-12">
                  Save date
                </Button>
              </div>
              {goalDateStatus ? (
                <p
                  id="goalDateStatus"
                  role={goalDateStatus.type === "error" ? "alert" : "status"}
                  className={`flex items-start gap-2 rounded-control border-l-2 px-3 py-2 text-caption ${goalDateStatus.type === "error" ? "border-critical-line bg-critical-surface text-critical" : "border-accent-line bg-accent-subtle text-accent"}`}
                >
                  {goalDateStatus.type === "saved" ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : null}
                  <span>{goalDateStatus.message}</span>
                </p>
              ) : null}
            </Field>
            <p className="text-caption text-tertiary">Leave the target date empty to follow your weight trend without a deadline.</p>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Field label="Theme" htmlFor="themePreference">
                <Select
                  value={theme}
                  onValueChange={(value) => {
                    if (value === "light" || value === "dark" || value === "system") {
                      setTheme(value as ThemePreference);
                    }
                  }}
                >
                  <SelectTrigger id="themePreference" className="h-12 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">Light (Editorial paper)</SelectItem>
                    <SelectItem value="dark">Dark (Warm obsidian)</SelectItem>
                    <SelectItem value="system">System default</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Bodyweight unit" htmlFor="bodyweightUnit">
                <Input id="bodyweightUnit" value={`Pounds (${BODYWEIGHT_UNIT})`} readOnly className="h-12" />
              </Field>
              <Field label="Training load unit" htmlFor="workoutLoadUnit">
                <Input id="workoutLoadUnit" value={`Kilograms (${WORKOUT_LOAD_UNIT})`} readOnly className="h-12" />
              </Field>
              <Field label="Distance unit" htmlFor="distanceUnit">
                <Select
                  value={settings.distanceUnit}
                  onValueChange={(value) => {
                    updateSettings((current) => ({
                      ...current,
                      distanceUnit: value === "km" ? "km" : "mi",
                    }));
                  }}
                >
                  <SelectTrigger id="distanceUnit" className="h-12 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mi">Miles</SelectItem>
                    <SelectItem value="km">Kilometers</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
        </CardContent>
      </Card>

      <Card id="data" className="mb-6 settings-panel">
        <CardHeader>
          <CardTitle>Portable backups &amp; data export</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Button type="button" variant="secondary" onClick={() => void handleSingleCsvExport("workouts")} disabled={isExporting} className="justify-start">
              {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 text-accent" />}
              Workouts CSV
            </Button>
            <Button type="button" variant="secondary" onClick={() => void handleSingleCsvExport("steps")} disabled={isExporting} className="justify-start">
              {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 text-accent" />}
              Steps CSV
            </Button>
            <Button type="button" variant="secondary" onClick={() => void handleSingleCsvExport("weight")} disabled={isExporting} className="justify-start">
              {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 text-accent" />}
              Weigh-ins CSV
            </Button>
            <Button type="button" variant="secondary" onClick={handleExportJson} disabled={isExporting} className="justify-start">
              {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 text-accent" />}
              Export JSON backup
            </Button>
          </div>

          <div className="flex flex-wrap gap-3 border-t border-rule pt-3">
            <Button type="button" variant="secondary" size="sm" onClick={handleExportCsv} disabled={isExporting}>
              {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Export all CSV files
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} disabled={isImporting}>
              {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Import JSON backup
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

          <div className="rounded-control border-l-2 border-ember-line bg-ember-surface px-3 py-2.5 text-row text-ember">
            Workouts CSV includes dated sessions, exercises, working sets, timed sets &amp; continuous flows, loads (kg), reps, RPE, estimated 1RM, volume, and notes. JSON backup preserves full round-trip restore data plus browser settings.
          </div>
        </CardContent>
      </Card>

      <Card id="danger-zone" className="mb-6 settings-panel border-t-2 border-t-critical">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-control bg-critical-surface text-critical">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <CardTitle>Danger zone</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <Button type="button" variant="critical" onClick={() => setIsClearOpen(true)}>
            <Trash2 className="h-4 w-4" />
            Clear all tracker data
          </Button>
        </CardContent>
      </Card>

      <Dialog open={!!pendingImport} onOpenChange={(open) => !open && !isImporting && setPendingImport(null)}>
        <DialogContent showCloseButton={!isImporting}>
          <DialogHeader>
            <DialogTitle>Preview destructive import</DialogTitle>
            <DialogDescription>
              This backup will replace existing tracker data after confirmation. Review the counts before continuing.
            </DialogDescription>
          </DialogHeader>
          {pendingImport ? (
            <div className="space-y-4">
              <div className="rounded-control bg-sunken px-3 py-2.5 text-row text-secondary">
                <p className="font-semibold text-foreground">{pendingImport.fileName}</p>
                <p className="mt-1 text-muted-foreground">
                  Version {pendingImport.preview.version ?? "unknown"} / {pendingImport.preview.exportedAt ? new Date(pendingImport.preview.exportedAt).toLocaleString() : "export date unavailable"}
                </p>
                <p className="mt-1 text-muted-foreground">
                  Date range: {pendingImport.preview.dateRange ? `${pendingImport.preview.dateRange.start} to ${pendingImport.preview.dateRange.end}` : "no dated records"}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                <ImportCount label="Weight" value={pendingImport.preview.counts.weightEntries} />
                <ImportCount label="Steps" value={pendingImport.preview.counts.dailyLogs} />
                <ImportCount label="Training sessions" value={pendingImport.preview.counts.workoutSessions} />
                <ImportCount label="Mobility" value={pendingImport.preview.counts.mobilityLogs} />
                <ImportCount label="Nutrition" value={pendingImport.preview.counts.nutritionDays} />
                <ImportCount label="Saved foods" value={pendingImport.preview.counts.savedFoods} />
                <ImportCount label="Pain check-ins" value={pendingImport.preview.counts.painCheckIns} />
                <ImportCount label="Recovery check-ins" value={pendingImport.preview.counts.recoveryCheckIns} />
                <ImportCount label="Supplements" value={pendingImport.preview.counts.supplementEntries} />
              </div>

              <div className="rounded-control border-l-2 border-critical-line bg-critical-surface px-3 py-2 text-row text-critical">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>This import replaces saved tracker data, including workouts, steps, weight, mobility, check-ins, supplements, nutrition records, and progress photos.</p>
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
            <Button type="button" variant="secondary" onClick={() => setPendingImport(null)} disabled={isImporting}>
              Cancel
            </Button>
            <Button type="button" variant="critical" onClick={handleConfirmImport} disabled={isImporting || importConfirmation !== "REPLACE"}>
              {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Replace and import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isClearOpen} onOpenChange={(open) => !isClearing && setIsClearOpen(open)}>
        <DialogContent showCloseButton={!isClearing}>
          <DialogHeader>
            <DialogTitle>Clear all data?</DialogTitle>
            <DialogDescription>
              This deletes steps, weight entries, training sessions, mobility logs, nutrition records, and saved items. Your account stays intact.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setIsClearOpen(false)} disabled={isClearing}>
              Cancel
            </Button>
            <Button type="button" variant="critical" onClick={handleClearAllData} disabled={isClearing}>
              {isClearing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Clear everything
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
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
    <div className="space-y-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function ImportCount({ label, value }: { label: string; value: number }) {
  return (
    <div className="border-t border-rule pt-3">
      <p className="text-label text-tertiary">{label}</p>
      <p className="num num-left mt-1 text-data-md font-medium text-primary">{value.toLocaleString()}</p>
    </div>
  );
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) {
    return `${Math.round(bytes / (1024 * 1024))} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function toRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

