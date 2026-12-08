"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";

const SW_URL = "/sw.js";

export function ServiceWorkerRegistration() {
  const [updateReady, setUpdateReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === "development") {
      return;
    }

    if (!("serviceWorker" in navigator)) {
      return;
    }

    const hadControllerOnLoad = Boolean(navigator.serviceWorker.controller);
    let isActive = true;
    let registrationRef: ServiceWorkerRegistration | null = null;

    const markUpdateReady = (worker?: ServiceWorker | null) => {
      if (!isActive) return;
      if (worker) waitingWorkerRef.current = worker;
      setDismissed(false);
      setUpdateReady(true);
    };

    const updateRegistration = () => {
      if (document.visibilityState !== "visible") {
        return;
      }

      void registrationRef?.update().catch(() => {
        // Update checks should fail quietly; users should still be able to use the app.
      });
    };

    const handleVisibilityChange = () => {
      updateRegistration();
    };

    const handleWindowFocus = () => {
      updateRegistration();
    };

    const handleControllerChange = () => {
      if (!hadControllerOnLoad) {
        return;
      }
      markUpdateReady(null);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);
    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);

    void navigator.serviceWorker
      .register(SW_URL, {
        scope: "/",
        updateViaCache: "none",
      })
      .then((registration) => {
        if (!isActive) {
          return;
        }

        registrationRef = registration;

        if (registration.waiting && navigator.serviceWorker.controller) {
          markUpdateReady(registration.waiting);
        }

        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;

          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              markUpdateReady(worker);
            }
          });
        });

        updateRegistration();
      })
      .catch(() => {
        // Registration should fail quietly; the app must remain usable without PWA support.
      });

    return () => {
      isActive = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleWindowFocus);
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
    };
  }, []);

  if (!updateReady || dismissed) return null;

  function handleRefresh() {
    try {
      waitingWorkerRef.current?.postMessage({ type: "SKIP_WAITING" });
    } catch {
      // Ignore postMessage failure; reload directly.
    }
    window.location.reload();
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-panel border border-accent/45 bg-raised/98 px-3.5 py-2.5 shadow-overlay backdrop-blur-md md:top-4 md:right-6 md:left-auto md:mx-0"
    >
      <button
        type="button"
        onClick={handleRefresh}
        className="flex min-h-10 flex-1 items-center gap-2 text-left text-caption font-medium text-primary hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
      >
        <RefreshCw className="size-4 shrink-0 text-accent" aria-hidden />
        <span>App update ready — Tap to refresh</span>
      </button>
      <button
        type="button"
        aria-label="Dismiss update notification"
        onClick={() => setDismissed(true)}
        className="flex size-9 shrink-0 items-center justify-center rounded-control text-tertiary hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
