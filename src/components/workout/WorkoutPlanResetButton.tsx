"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { resetCurrentWorkoutPlan } from "@/actions/workout";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useConfirmAction } from "@/lib/confirm-action";

export function WorkoutPlanResetButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const confirmCtrl = useConfirmAction();

  function handleReset() {
    confirmCtrl.requestConfirm({
      title: "Refresh training plan snapshot?",
      description: "Start a fresh copy of the next-week progressive overload plan? Any open session snapshot will be cleared.",
      confirmLabel: "Start new plan",
      onConfirm: () => {
        startTransition(async () => {
          const result = await resetCurrentWorkoutPlan();
          if (result.error) {
            toast.error(result.error);
            return;
          }

          toast.success("Started next-week progressive overload plan");
          router.refresh();
        });
      },
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        onClick={handleReset}
        disabled={isPending}
        className="max-w-full whitespace-normal text-left sm:whitespace-nowrap"
      >
        <RotateCcw className="h-4 w-4" />
        {isPending ? "Starting plan..." : "Start new plan"}
      </Button>
      {confirmCtrl.request ? (
        <ConfirmDialog
          open
          title={confirmCtrl.request.title}
          description={confirmCtrl.request.description}
          confirmLabel={confirmCtrl.request.confirmLabel}
          pending={confirmCtrl.pending || isPending}
          onConfirm={confirmCtrl.acceptConfirm}
          onCancel={confirmCtrl.cancelConfirm}
        />
      ) : null}
    </>
  );
}
