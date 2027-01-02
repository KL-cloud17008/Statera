"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CheckCircle2, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { createStepPairingCode, disconnectStepSync, getStepSyncStatus } from "@/actions/step-sync";
import { CopySyncButton } from "./CopySyncButton";
import { Button } from "@/components/ui/button";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Row, Rows, Section } from "@/components/ui/ledger";
import { ANDROID_DOWNLOAD, ANDROID_STEP_CONNECTION } from "@/lib/android-app";
import { cn } from "@/lib/utils";

type Status = Awaited<ReturnType<typeof getStepSyncStatus>>;

export function StepSyncSetup({ initialStatus }: { initialStatus: Status }) {
  const [status, setStatus] = useState(initialStatus);
  const [pairing, setPairing] = useState<{ code: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const guard = useRef(false);
  const disconnect = useConfirmDialog();

  async function run(operation: () => Promise<void>) {
    if (guard.current) return;
    guard.current = true;
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch {
      setError("Could not confirm the change. Check your connection and retry.");
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    const latest = await getStepSyncStatus();
    if (!latest) throw new Error("Not signed in");
    if (latest.pairedAt !== status?.pairedAt) setPairing(null);
    setStatus(latest);
  }

  return (
    <div className="space-y-8">
      {!status?.paired ? (
        <Section title="Samsung Health → Athanor">
          <div className="rounded-panel border border-rule bg-raised p-5 sm:p-6">
            <p className="max-w-2xl text-row text-secondary">
              Your phone reads Samsung Health steps through Health Connect and sends daily totals to
              Athanor. Pair it once, then leave automatic uploads on.
            </p>
            <ol className="mt-5 grid gap-4 md:grid-cols-3">
              <li className="flex flex-col justify-between rounded-control border border-rule bg-sunken/40 p-4">
                <div>
                  <p className="num text-caption font-medium text-tertiary">01 · Install</p>
                  <h3 className="mt-1.5 text-row font-semibold text-primary">
                    Athanor for Android
                  </h3>
                  <p className="mt-2 text-caption text-secondary">
                    On an existing phone, choose Update. Keep Athanor installed and keep its app
                    data to preserve pairing.
                  </p>
                </div>
                <Button asChild className="mt-4 w-full sm:w-auto" variant="primary">
                  <a href={ANDROID_DOWNLOAD} download="athanor.apk">
                    Download Android app
                  </a>
                </Button>
              </li>

              <li className="rounded-control border border-rule bg-sunken/40 p-4">
                <p className="num text-caption font-medium text-tertiary">02 · Allow steps</p>
                <h3 className="mt-1.5 text-row font-semibold text-primary">
                  Open Step connection
                </h3>
                <p className="mt-2 text-caption text-secondary">
                  Allow steps and background reading in Health Connect. Keep Samsung Health allowed
                  to write steps.
                </p>
              </li>

              <li className="rounded-control border border-rule bg-sunken/40 p-4">
                <p className="num text-caption font-medium text-tertiary">03 · Connect</p>
                <h3 className="mt-1.5 text-row font-semibold text-primary">
                  Enter a one-time code
                </h3>
                <p className="mt-2 text-caption text-secondary">
                  Create a code below and enter it in Step connection. Your Athanor password stays
                  on the website.
                </p>
              </li>
            </ol>

            <div className="mt-5 flex flex-wrap gap-2.5 border-t border-rule pt-4">
              <Button asChild variant="secondary">
                <a href={ANDROID_STEP_CONNECTION}>Open step connection</a>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/android">Install &amp; update help</Link>
              </Button>
            </div>
          </div>
        </Section>
      ) : null}

      <Section
        title="Connection"
        action={
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(refresh)}>
            <RefreshCw className={cn("size-3.5", busy && "animate-spin")} aria-hidden />
            Refresh status
          </Button>
        }
      >
        <div className="rounded-panel border border-rule bg-raised p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4">
            <div className="flex items-center gap-2.5">
              {status?.paired ? (
                <CheckCircle2
                  className="size-5 shrink-0 text-emerald-700 dark:text-emerald-300"
                  aria-hidden
                />
              ) : (
                <Smartphone className="size-5 shrink-0 text-tertiary" aria-hidden />
              )}
              <div>
                <p className="text-body font-semibold text-primary">
                  {status?.paired
                    ? status.deviceLabel || "Android phone paired"
                    : "No Android phone paired"}
                </p>
                <p className="text-caption text-tertiary">Samsung Health via Health Connect</p>
              </div>
            </div>

            <span
              className={cn(
                "inline-flex items-center rounded-pill border px-2.5 py-0.5 text-caption font-medium",
                status?.paired
                  ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                  : "border-rule bg-sunken text-secondary"
              )}
            >
              {status?.paired ? "Connected" : "Not paired"}
            </span>
          </div>

          <Rows columns="minmax(0,1fr) minmax(0,1fr)">
            <Row columns="minmax(0,1fr) minmax(0,1fr)">
              <span className="text-secondary">Phone</span>
              <span className="text-right font-medium text-primary">
                {status?.paired ? status.deviceLabel || "Android phone paired" : "Not paired"}
              </span>
            </Row>
            <Row columns="minmax(0,1fr) minmax(0,1fr)">
              <span className="text-secondary">Last upload</span>
              <span className="num text-right text-primary whitespace-normal break-words">
                {status?.paired && status.lastSyncAt
                  ? new Date(status.lastSyncAt).toLocaleString(undefined, {
                      timeZone: status.timezone,
                    })
                  : "No upload yet"}
              </span>
            </Row>
            <Row columns="minmax(0,1fr) minmax(0,1fr)">
              <span className="text-secondary">Daily totals use</span>
              <span className="break-words text-right text-primary">
                {status?.timezone || "Your account time zone"}
              </span>
            </Row>
          </Rows>

          {status?.paired ? (
            <div className="mt-5 space-y-3 border-t border-rule pt-4">
              <h3 className="text-row font-semibold text-primary">Check overnight sync</h3>
              <p className="max-w-2xl text-caption text-secondary">
                Last upload includes manual syncs and app launches. In Athanor 1.3.1, open Step
                connection and look for{" "}
                <strong className="font-medium text-primary">Last background upload</strong>. A
                scheduled upload from overnight confirms your phone synced on its own.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <Button asChild variant="primary">
                  <a href={ANDROID_STEP_CONNECTION}>Open step connection</a>
                </Button>
                <Button asChild variant="secondary">
                  <Link href="/android">Update Android app</Link>
                </Button>
              </div>
              <p className="text-caption text-tertiary">
                Choose Update to keep this pairing. A new code is only needed to replace the
                connection.
              </p>
            </div>
          ) : (
            <p className="mt-4 border-t border-rule pt-4 text-caption text-secondary">
              Match your phone’s time zone in{" "}
              <Link className="font-medium text-primary underline underline-offset-4" href="/settings">
                Settings
              </Link>{" "}
              before pairing. The Android app will ask you to confirm if they differ.
            </p>
          )}

          <div className="mt-5 flex flex-wrap gap-2.5 border-t border-rule pt-4">
            <Button
              variant={status?.paired ? "secondary" : "primary"}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const result = await createStepPairingCode();
                  if (result.error || !result.code || !result.expiresAt) {
                    setError(result.error || "Could not create a code.");
                    return;
                  }
                  setPairing({ code: result.code, expiresAt: result.expiresAt });
                })
              }
            >
              {busy ? "Working…" : status?.paired ? "Pair another phone" : "Create pairing code"}
            </Button>

            {status?.paired || pairing ? (
              <Button
                variant="ghost"
                className="text-critical hover:text-critical"
                disabled={busy}
                onClick={() =>
                  disconnect.confirm({
                    title: status?.paired ? "Disconnect this phone?" : "Cancel this code?",
                    description: status?.paired
                      ? "Step uploads will stop and any pending code will expire. Your saved totals and workouts will stay intact. You’ll need a new code to reconnect."
                      : "This code will stop working. You can create another one at any time.",
                    confirmLabel: status?.paired ? "Disconnect phone" : "Cancel code",
                    cancelLabel: status?.paired ? "Keep connected" : "Keep code",
                    variant: "critical",
                    onConfirm: () =>
                      run(async () => {
                        const result = await disconnectStepSync();
                        if (result.error) {
                          setError(result.error);
                          return;
                        }
                        setPairing(null);
                        await refresh();
                      }),
                  })
                }
              >
                {status?.paired ? "Disconnect phone" : "Cancel code"}
              </Button>
            ) : null}
          </div>

          {disconnect.dialog}

          <div className="flex min-w-0 flex-wrap gap-2">
            <CopySyncButton label="Copy pairing link" />
            <CopySyncButton label="Copy APK link" path={ANDROID_DOWNLOAD} />
          </div>

          {pairing ? (
            <div
              className="mt-5 rounded-control border border-accent-line bg-accent-subtle/60 p-4"
              role="status"
            >
              <p className="text-caption font-medium text-secondary">
                Enter in Athanor → Step connection
              </p>
              <output
                aria-label="Pairing code"
                className="num mt-2 block font-mono text-2xl font-semibold tracking-wider text-primary sm:text-3xl"
              >
                {pairing.code}
              </output>
              <CopySyncButton label="Copy pairing code" code={pairing.code} />
              <p className="mt-2 text-caption text-secondary">
                One use · expires{" "}
                {new Date(pairing.expiresAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                .{" "}
                {status?.paired
                  ? "Your current phone stays connected until the new code is used."
                  : "Refresh status after pairing."}
              </p>
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="mt-4 text-sm text-critical">
              {error}
            </p>
          ) : null}
        </div>
      </Section>

      <Section title="What gets saved">
        <div className="rounded-panel border border-rule bg-raised p-5 sm:p-6">
          <div className="mb-3 flex items-center gap-2 text-row font-medium text-primary">
            <ShieldCheck className="size-4 shrink-0 text-accent" aria-hidden />
            <span>Sync rules &amp; manual override protection</span>
          </div>
          <ul className="max-w-2xl list-disc space-y-2 pl-5 text-row text-secondary">
            <li>
              Samsung Health daily totals from the day you pair onward. Earlier tracker history
              stays unchanged.
            </li>
            <li>
              Uploads replace the last phone total for a date; they never add it twice. Existing
              manual totals and later corrections take priority.
            </li>
            <li>
              Automatic uploads run approximately hourly when Android allows, survive phone reboots
              and app updates, finalize yesterday after midnight, and catch up automatically when
              you open Athanor.
            </li>
            <li>
              On Samsung One UI, choose{" "}
              <strong className="font-medium text-primary">
                Android Settings → Apps → Athanor → Battery → Unrestricted
              </strong>{" "}
              to reduce delays. Also check Samsung’s Sleeping apps and Deep sleeping apps lists.
            </li>
            <li>
              Only steps are shared. Disconnect here at any time; already saved totals stay in your
              history.
            </li>
          </ul>
        </div>
      </Section>
    </div>
  );
}
