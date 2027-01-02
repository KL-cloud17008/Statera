import { getWeeklyCatchUpReport } from "@/actions/workout";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { DesktopSidebar, type OpenSessionIndicator } from "@/components/layout/DesktopSidebar";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { PresentationFrame } from "@/components/layout/PresentationFrame";
import { OfflineWorkoutAccount } from "@/components/workout/OfflineWorkout";
import { OfflineQueueIndicator } from "@/components/workout/OfflineQueueIndicator";
import { PersistentRestDock } from "@/components/workout/PersistentRestDock";
import { getCurrentAuthUser, getOrCreateCurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { parseWorkoutSessionMeta } from "@/lib/workout-session-meta";

async function loadOpenSessionIndicator(): Promise<OpenSessionIndicator> {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user) return null;
    const open = await prisma.workoutSession.findFirst({
      where: { userId: user.id, completed: false },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        notes: true,
        _count: { select: { sets: true } },
        workoutPlan: { select: { sessionName: true } },
      },
    });
    if (!open) return null;
    const meta = parseWorkoutSessionMeta(open.notes);
    return {
      id: open.id,
      sessionName: meta?.label || open.workoutPlan?.sessionName || "Custom Session",
      savedSets: open._count.sets,
    };
  } catch {
    return null;
  }
}

async function loadMissedSetsThisWeek(): Promise<number> {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user) return 0;
    const report = await getWeeklyCatchUpReport(user.id, user.timezone);
    return report?.totalDeficitSets ?? 0;
  } catch {
    return 0;
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [authUser, openSession, missedSetsThisWeek, movements] = await Promise.all([
    getCurrentAuthUser(),
    loadOpenSessionIndicator(),
    loadMissedSetsThisWeek(),
    getOrCreateCurrentUser().then(user => user ? prisma.sessionSet.groupBy({
      where: { workoutSession: { userId: user.id } },
      by: ["exerciseName"],
      orderBy: { exerciseName: "asc" },
    }) : []),
  ]);

  return (
    <div className="min-h-dvh overflow-x-clip">
      <OfflineWorkoutAccount accountId={authUser?.id ?? null} />
      <a href="#main-content" className="skip-link">Skip to content</a>
      <DesktopSidebar openSession={openSession} missedSetsThisWeek={missedSetsThisWeek} />
      <MobileHeader openSession={openSession} missedSetsThisWeek={missedSetsThisWeek} />
      <OfflineQueueIndicator />
      <CommandPalette movements={movements.map(item => item.exerciseName)} openSession={openSession} missedSetsThisWeek={missedSetsThisWeek} />
      <PersistentRestDock activeSession={openSession} />

      <main
        id="main-content"
        tabIndex={-1}
        className="min-w-0 pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-rail"
      >
        <PresentationFrame>{children}</PresentationFrame>
      </main>
      <MobileBottomNav openSession={openSession} />
    </div>
  );
}
