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

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [authUser, openSession] = await Promise.all([
    getCurrentAuthUser(),
    loadOpenSessionIndicator(),
  ]);

  return (
    <div className="min-h-dvh bg-canvas">
      <OfflineWorkoutAccount accountId={authUser?.id ?? null} />
      <a href="#main-content" className="skip-link">Skip to content</a>
      <DesktopSidebar openSession={openSession} />
      <MobileHeader openSession={openSession} />
      <OfflineQueueIndicator />
      <CommandPalette openSession={openSession} />
      <PersistentRestDock activeSession={openSession} />

      <main
        id="main-content"
        tabIndex={-1}
        className="pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-rail"
      >
        <PresentationFrame>{children}</PresentationFrame>
      </main>
      <MobileBottomNav openSession={openSession} />
    </div>
  );
}
