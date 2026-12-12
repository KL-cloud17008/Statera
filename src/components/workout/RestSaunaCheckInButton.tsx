"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Flame, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { logMobility } from "@/actions/mobility";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function RestSaunaCheckInButton({
  initialLogged = false,
  className,
}: {
  initialLogged?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [logged, setLogged] = useState(initialLogged);
  const [pending, startTransition] = useTransition();

  function handleCheckIn() {
    if (logged || pending) return;
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("type", "POST_WORKOUT");
        formData.set("version", "Rest & Recovery — Sauna Check-In");
        formData.set("notes", "Optional sauna / recovery check-in");
        const result = await logMobility(formData);
        if (result.error) {
          if (/already logged/i.test(result.error)) {
            setLogged(true);
            toast.info("Recovery / sauna already logged today");
            return;
          }
          toast.error(result.error);
          return;
        }
        setLogged(true);
        toast.success("Sauna / recovery check-in logged");
        router.refresh();
      } catch {
        toast.error("Could not save check-in. Try again in a moment.");
      }
    });
  }

  if (logged) {
    return (
      <span
        className={cn(
          "inline-flex min-h-11 items-center gap-2 rounded-control border border-accent/40 bg-accent-subtle px-3.5 py-2 text-caption font-medium text-accent",
          className
        )}
      >
        <CheckCircle2 className="size-4 shrink-0" aria-hidden />
        Sauna / recovery logged today
      </span>
    );
  }

  return (
    <Button
      type="button"
      variant="secondary"
      disabled={pending}
      onClick={handleCheckIn}
      className={cn("min-h-11", className)}
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Flame className="size-4 text-accent" aria-hidden />
      )}
      {pending ? "Logging…" : "1-tap sauna / recovery check-in"}
    </Button>
  );
}
