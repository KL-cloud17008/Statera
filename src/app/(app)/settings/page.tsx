import type { Metadata } from "next";
import { getStepSyncStatus } from "@/actions/step-sync";
import { SettingsPageClient } from "@/components/settings/SettingsPageClient";
import { getOrCreateCurrentUser } from "@/lib/current-user";

export const metadata: Metadata = {
  title: "Settings | Athanor",
  description:
    "Manage bodyweight and step goals, appearance preferences, Android Health Connect sync, backups, and data safety controls.",
};

export default async function SettingsPage() {
  const user = await getOrCreateCurrentUser();
  if (!user) {
    return null;
  }

  let stepSyncStatus: Awaited<ReturnType<typeof getStepSyncStatus>> = null;
  try {
    stepSyncStatus = await getStepSyncStatus();
  } catch {
    stepSyncStatus = null;
  }

  return (
    <SettingsPageClient
      profile={{
        email: user.email,
        heightInches: user.heightInches,
        startWeight: user.startWeight,
        goalWeight: user.goalWeight,
        timezone: user.timezone,
      }}
      stepSyncStatus={stepSyncStatus}
    />
  );
}
