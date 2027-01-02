"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { getTodayDateString, parseDate } from "@/lib/dates";

type PainActionResult = {
  error?: string;
  revision?: string;
};

export type SerializedPainCheckIn = {
  date: string;
  footPain: number;
  lowerBackPain: number | null;
};

function parsePainValue(raw: FormDataEntryValue | null) {
  if (raw == null || raw === "") {
    return undefined;
  }

  if (typeof raw !== "string" || !/^\d{1,2}$/.test(raw)) return null;
  const value = Number(raw);
  if (Number.isNaN(value) || value < 0 || value > 10) {
    return null;
  }

  return value;
}

export async function logPainCheckIn(formData: FormData): Promise<PainActionResult> {
  const user = await getOrCreateCurrentUser();
  if (!user) {
    return { error: "Not authenticated" };
  }

  const footPain = parsePainValue(formData.get("footPain"));
  if (footPain == null) {
    return { error: "Foot pain must be a number from 0 to 10" };
  }

  const lowerBackPain = parsePainValue(formData.get("lowerBackPain"));
  if (lowerBackPain === null) {
    return { error: "Lower-back pain must be a number from 0 to 10" };
  }

  // Stored per local calendar day (same convention as steps).
  const date = parseDate(getTodayDateString(user.timezone));

  const saved = await prisma.painCheckIn.upsert({
    where: { userId_date: { userId: user.id, date } },
    // An omitted secondary value leaves any previously logged value in place.
    update: { footPain, ...(lowerBackPain !== undefined ? { lowerBackPain } : {}) },
    create: {
      userId: user.id,
      date,
      footPain,
      lowerBackPain: lowerBackPain ?? null,
    },
  });

  revalidatePath("/");
  revalidatePath("/mobility");
  revalidatePath("/workout/suggestions");
  return { revision: saved.updatedAt.toISOString() };
}

// A stale Undo must never change a newer check-in, including one on another device.
export async function undoQuickPain(date: string, revision: string, previous: SerializedPainCheckIn | null) {
  const user = await getOrCreateCurrentUser();
  if (!user || date !== getTodayDateString(user.timezone) || !revision ||
      (previous && (parsePainValue(String(previous.footPain)) == null ||
       (previous.lowerBackPain !== null && parsePainValue(String(previous.lowerBackPain)) == null)))) {
    return { error: "Check-in unavailable." };
  }
  const where = { userId: user.id, date: parseDate(date), updatedAt: new Date(revision) };
  const result = previous
    ? await prisma.painCheckIn.updateMany({ where, data: {
        footPain: Number(previous.footPain), lowerBackPain: previous.lowerBackPain == null ? null : Number(previous.lowerBackPain),
      } })
    : await prisma.painCheckIn.deleteMany({ where });
  if (!result.count) return { error: "Check-in changed. Review it before editing." };
  revalidatePath("/");
  revalidatePath("/mobility");
  revalidatePath("/workout/suggestions");
  return {};
}

export async function getLatestPainCheckIn(
  userId: string
): Promise<SerializedPainCheckIn | null> {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return null;
  const latest = await prisma.painCheckIn.findFirst({
    where: { userId },
    orderBy: { date: "desc" },
  });

  if (!latest) {
    return null;
  }

  return {
    date: latest.date.toISOString().split("T")[0],
    footPain: latest.footPain,
    lowerBackPain: latest.lowerBackPain,
  };
}
