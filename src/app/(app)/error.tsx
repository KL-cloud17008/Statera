"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="py-6 sm:py-10">
      <section
        role="alert"
        aria-labelledby="app-error-heading"
        className="mx-auto max-w-lg rounded-panel border border-rule border-t-2 border-t-critical bg-raised p-6 sm:p-8"
      >
        <div className="flex items-start gap-3.5">
          <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-control border border-critical-line bg-critical-surface text-critical">
            <AlertTriangle className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 id="app-error-heading">Couldn’t load this page</h1>
            <p className="mt-2.5 text-body text-secondary">
              Check your connection and try again. A failed request does not confirm that an entry was saved.
            </p>
          </div>
        </div>

        {error?.digest ? (
          <div className="mt-5 rounded-control border border-rule bg-sunken px-3.5 py-2.5 text-caption text-tertiary">
            Reference:{" "}
            <span className="num font-medium text-secondary whitespace-normal break-all">{error.digest}</span>
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-3 border-t border-rule pt-5">
          <Button
            variant="primary"
            className="h-12"
            disabled={pending}
            onClick={() =>
              startTransition(() => {
                router.refresh();
                reset();
              })
            }
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <RefreshCw className="size-4" aria-hidden />
            )}
            {pending ? "Retrying…" : "Try again"}
          </Button>
          <Button asChild variant="secondary" className="h-12">
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden />
              Dashboard
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
