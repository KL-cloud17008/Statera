"use server";

import { prisma } from "@/lib/db";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { ensureStepSyncSchema, lockStepUser, stepSyncInstalled } from "@/lib/step-sync/schema";
import { newPairingCode, secretHash } from "@/lib/step-sync/protocol";
import { evaluateAutoSyncReadiness, type StepSyncOverview } from "@/lib/step-sync/status";
import { addDaysToDateString, getTodayDateString } from "@/lib/dates";
import { formText, measurementDate, validateMeasurementDate } from "@/lib/measurement-input";
import { revalidatePath } from "next/cache";

export async function getStepSyncStatus() {
  const user = await getOrCreateCurrentUser();
  if (!user) return null;
  const connection = (await stepSyncInstalled())
    ? await prisma.stepSyncConnection.findUnique({ where: { userId: user.id } })
    : null;
  return {
    paired: !!connection?.tokenHash,
    deviceLabel: connection?.deviceLabel ?? null,
    pairedAt: connection?.pairedAt?.toISOString() ?? null,
    lastSyncAt: connection?.lastSyncAt?.toISOString() ?? null,
    startedOn: connection?.startedOn?.toISOString().slice(0, 10) ?? null,
    timezone: user.timezone,
  };
}

export async function getStepSyncOverview(
  userId: string,
  entries: Array<{ date: string; steps: number | null }>,
  days = 180
): Promise<StepSyncOverview | null> {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return null;

  const installed = await stepSyncInstalled();
  const connection = installed
    ? await prisma.stepSyncConnection.findUnique({ where: { userId: user.id } })
    : null;

  const entriesByDate: Record<string, number | null> = {};
  for (const entry of entries) {
    entriesByDate[entry.date] = entry.steps;
  }

  const recordsByDate: Record<string, { lastSteps: number | null; blocked: boolean }> = {};
  if (connection && typeof prisma.stepSyncRecord?.findMany === "function") {
    const today = getTodayDateString(user.timezone);
    const since = measurementDate(addDaysToDateString(today, -(Math.max(7, days) - 1)));
    const records = await prisma.stepSyncRecord.findMany({
      where: { connectionId: connection.id, date: { gte: since, lte: measurementDate(today) } },
    });
    for (const rec of records) {
      recordsByDate[rec.date.toISOString().slice(0, 10)] = {
        lastSteps: rec.lastSteps,
        blocked: rec.blocked,
      };
    }
  }

  return evaluateAutoSyncReadiness({
    paired: Boolean(connection?.tokenHash),
    deviceLabel: connection?.deviceLabel ?? null,
    timezone: user.timezone,
    startedOn: connection?.startedOn?.toISOString().slice(0, 10) ?? null,
    pairedAt: connection?.pairedAt?.toISOString() ?? null,
    lastSyncAt: connection?.lastSyncAt?.toISOString() ?? null,
    entriesByDate,
    recordsByDate,
  });
}

export async function createStepPairingCode() {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Sign in to Athanor first." };
  await ensureStepSyncSchema();
  const code = newPairingCode();
  const expires = new Date(Date.now() + 600000);
  await prisma.$transaction(async (tx) => {
    await lockStepUser(tx, user.id);
    await tx.stepSyncConnection.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        startedOn: measurementDate(getTodayDateString(user.timezone)),
        timezone: user.timezone,
        pairCodeHash: secretHash(code),
        pairCodeExpiresAt: expires,
      },
      update: { pairCodeHash: secretHash(code), pairCodeExpiresAt: expires },
    });
  });
  return { code: code.match(/.{4}/g)!.join("-"), expiresAt: expires.toISOString() };
}

export async function disconnectStepSync() {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  if (!(await stepSyncInstalled())) return {};
  await prisma.$transaction(async (tx) => {
    await lockStepUser(tx, user.id);
    await tx.stepSyncConnection.updateMany({
      where: { userId: user.id },
      data: { tokenHash: null, pairCodeHash: null, pairCodeExpiresAt: null },
    });
  });
  revalidatePath("/steps/connect");
  revalidatePath("/steps");
  revalidatePath("/");
  return {};
}

/**
 * Re-enables automatic phone step sync for a manually overridden or deleted date.
 * If the phone previously uploaded a total for that date, restores that synced total
 * immediately and clears the manual block so newer uploads replace it cleanly.
 */
export async function revertStepDateToAutoSync(
  formData: FormData
): Promise<{ error?: string; restoredSteps?: number | null }> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const dateStr = formText(formData, "date");
  const dateError = validateMeasurementDate(dateStr, user.timezone);
  if (dateError) return { error: dateError };
  if (!(await stepSyncInstalled())) {
    return { error: "Automatic step sync is not configured yet." };
  }

  const targetDate = measurementDate(dateStr);
  const outcome = await prisma.$transaction(
    async (tx) => {
      await lockStepUser(tx, user.id);
      const connection = await tx.stepSyncConnection.findUnique({ where: { userId: user.id } });
      if (!connection || !connection.tokenHash) {
        return { error: "Pair your Android phone before reverting a day to automatic sync." };
      }
      if (targetDate < connection.startedOn || connection.timezone !== user.timezone) {
        return { error: "This date is outside the current phone connection. Your entry was kept." };
      }

      const key = { connectionId: connection.id, date: targetDate };
      const record = await tx.stepSyncRecord.findUnique({ where: { connectionId_date: key } });
      const existingLog = await tx.dailyLog.findUnique({
        where: { userId_date: { userId: user.id, date: targetDate } },
      });

      if (record && record.lastSteps != null) {
        if (existingLog) {
          await tx.dailyLog.update({
            where: { id: existingLog.id },
            data: { steps: record.lastSteps },
          });
        } else {
          await tx.dailyLog.create({
            data: { userId: user.id, date: targetDate, steps: record.lastSteps },
          });
        }
        await tx.stepSyncRecord.update({
          where: { connectionId_date: key },
          data: { blocked: false, observedAt: null },
        });
        return { restoredSteps: record.lastSteps };
      }

      if (existingLog && existingLog.steps != null) {
        return { error: "No phone total is available for this date. Your manual entry was kept." };
      }
      await tx.stepSyncRecord.deleteMany({
        where: { connectionId: connection.id, date: targetDate },
      });
      return { restoredSteps: null };
    },
    { isolationLevel: "Serializable" }
  );

  if (outcome.error) return outcome;
  revalidatePath("/steps");
  revalidatePath("/");
  revalidatePath("/steps/connect");
  return outcome;
}
