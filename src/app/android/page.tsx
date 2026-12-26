import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/layout/BrandMark";
import { Button } from "@/components/ui/button";
import { PageTitle, Row, Rows, Section } from "@/components/ui/ledger";
import { ANDROID_DOWNLOAD, ANDROID_STEP_CONNECTION } from "@/lib/android-app";

export const metadata: Metadata = {
  title: "Athanor for Android",
  description: "Install Athanor on Android for training, mobility, steps, weight and your existing history.",
};

export default function AndroidPage() {
  const sha256 = createHash("sha256")
    .update(readFileSync(join(process.cwd(), "public", ANDROID_DOWNLOAD)))
    .digest("hex");
  return (
    <main className="android-guide mx-auto min-h-dvh max-w-3xl px-4 py-4 sm:px-8 sm:py-8">
      <Link href="/" className="mb-5 inline-flex min-h-touch items-center gap-2 font-semibold tracking-tight">
        <span className="app-symbol"><BrandMark className="size-6" /></span>
        Athanor
      </Link>
      <PageTitle title="Athanor for Android" />

      <Section title="Install or update">
        <p className="max-w-2xl text-row text-secondary">
          Training, Mobility, Flexibility &amp; Balance, Steps, Weight and Settings use the same account and records as the website.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild variant="primary">
            <a href={`${ANDROID_DOWNLOAD}?sha256=${sha256}`} download="athanor.apk">
              Download Athanor · Android
            </a>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/">Open website</Link>
          </Button>
        </div>
        <p className="mt-3 text-caption text-tertiary">
          Signed APK 1.3.1 · Android 9 or later · Personal APK installation
        </p>
        <details className="mt-2 text-caption text-secondary">
          <summary className="min-h-touch cursor-pointer py-3">Verify download (SHA-256)</summary>
          <code className="my-2 block select-all break-all">{sha256}</code>
          <a href={`${ANDROID_DOWNLOAD}.sha256?sha256=${sha256}`} download className="inline-flex min-h-touch items-center underline underline-offset-4">
            Download checksum
          </a>
        </details>
        <ol className="mt-2 list-decimal space-y-3 pl-5 text-row text-secondary">
          <li>Download the APK on your Android phone.</li>
          <li>Open the download and allow your browser to install it when Android asks.</li>
          <li>
            Open <strong className="font-medium text-primary">Athanor</strong> and sign in to your existing account if needed.
          </li>
        </ol>
        <p className="mt-4 rounded-control bg-sunken p-4 text-row text-secondary">
          Already have Athanor or Athanor Steps? Choose <strong>Update</strong> when Android asks. If Android refuses the update, stop and keep the current app installed. Uninstalling or clearing app data removes the saved pairing.
        </p>
      </Section>

      <Section title="Inside the app">
        <Rows columns="minmax(0,1fr)">
          <Row columns="minmax(0,1fr)">
            <div>
              <h3 className="font-semibold text-primary">Correct a set while you train</h3>
              <p className="mt-1 text-caption text-secondary">
                Tap Edit last in the workout bar or tap any logged set under Session exercises. Save changes to return to your current set with your draft and rest timer intact.
              </p>
            </div>
          </Row>
          <Row columns="minmax(0,1fr)">
            <div>
              <h3 className="font-semibold text-primary">Quick access</h3>
              <p className="mt-1 text-caption text-secondary">
                Press and hold the app icon for Training, Weight or Step connection. All other pages are in the app’s menu.
              </p>
            </div>
          </Row>
          <Row columns="minmax(0,1fr)">
            <div>
              <h3 className="font-semibold text-primary">Connected to your website</h3>
              <p className="mt-1 text-caption text-secondary">
                The app opens the current Athanor website in a verified browser activity. Keep Chrome updated. An internet connection is needed to load pages and save records.
              </p>
            </div>
          </Row>
        </Rows>
      </Section>

      <Section title="Samsung Health automatic steps" id="steps">
        <p className="max-w-2xl text-secondary">
          Already paired? Keep your connection and check permissions in Step connection. For a new connection, open Steps → Automatic sync, create a code and enter it in Step connection.
        </p>
        <p className="mt-3 max-w-2xl text-caption text-secondary">
          To verify overnight sync, look for <strong>Scheduled</strong> under <strong>Last background upload</strong> the next morning. This record starts with version 1.3.0. Opening Athanor or tapping Sync now keeps it intact.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild variant="secondary">
            <a href={ANDROID_STEP_CONNECTION}>Open step connection</a>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/steps/connect">Pairing page</Link>
          </Button>
        </div>
        <div id="checklist" className="mt-6 rounded-panel border border-rule bg-raised p-4">
          <h3 className="text-row font-semibold text-primary">Samsung One UI automatic sync checklist</h3>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-caption text-secondary">
            <li>
              <strong className="font-medium text-primary">Samsung Health → Health Connect:</strong> Open Samsung Health → Settings → Health Connect and ensure <strong className="font-medium text-primary">Steps</strong> write access is turned on.
            </li>
            <li>
              <strong className="font-medium text-primary">Athanor permissions:</strong> In Health Connect → App permissions → Athanor, allow both <strong className="font-medium text-primary">Steps</strong> and <strong className="font-medium text-primary">Allow background access</strong>.
            </li>
            <li>
              Open Android Settings → Apps → Athanor → Battery and choose <strong className="font-medium text-primary">Unrestricted</strong>. Check that Athanor is outside Samsung’s Sleeping apps and Deep sleeping apps lists. Android can still delay hourly uploads.
            </li>
          </ol>
        </div>
      </Section>
    </main>
  );
}
