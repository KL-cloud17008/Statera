"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { RefreshCw, WifiOff, X } from "lucide-react";

const SW_URL = "/sw.js";

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine !== false;
}

export function ServiceWorkerRegistration() {
  const pathname = usePathname();
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    () => true
  );
  const [updateReady, setUpdateReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [offlineDismissed, setOfflineDismissed] = useState(false);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);

  useEffect(() => {
    const handleOnline = () => setOfflineDismissed(false);
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, []);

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

  // Authenticated routes already show OfflineQueueIndicator in (app)/layout.tsx;
  // render the lightweight offline cue only on public routes to avoid duplicates.
  const isPublicRoute = pathname === "/login" || pathname === "/android";
  const showOfflineBanner = !isOnline && isPublicRoute && !offlineDismissed;
  const showUpdateToast = updateReady && !dismissed;

  if (!showUpdateToast && !showOfflineBanner) {
    return null;
  }

  function handleRefresh() {
    try {
      waitingWorkerRef.current?.postMessage({ type: "SKIP_WAITING" });
    } catch {
      // Ignore postMessage failure; reload directly.
    }
    window.location.reload();
  }

  return (
    <div className="pointer-events-none fixed inset-x-3 top-[calc(3.75rem+env(safe-area-inset-top))] z-50 mx-auto flex max-w-md flex-col gap-2 md:top-auto md:bottom-6 md:right-6 md:left-auto md:mx-0">
      {showUpdateToast ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-center gap-3 rounded-panel border border-rule-strong border-l-2 border-l-accent bg-raised p-3 shadow-overlay"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-control border border-accent-line bg-accent-subtle text-accent">
            <RefreshCw className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-row font-semibold text-primary">Update ready</p>
            <p className="text-caption text-secondary">
              Refresh to load the latest version of Athanor.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex min-h-11 items-center justify-center rounded-control bg-ink px-3.5 text-caption font-medium text-on-ink transition-colors hover:bg-ink-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Refresh
            </button>
            <button
              type="button"
              aria-label="Dismiss update notification"
              onClick={() => setDismissed(true)}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-tertiary transition-colors hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      ) : null}

      {showOfflineBanner ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto flex items-center gap-3 rounded-panel border border-ember-line bg-raised p-3 shadow-overlay"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-control border border-ember-line bg-ember-surface text-ember">
            <WifiOff className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-row font-semibold text-primary">You’re offline</p>
            <p className="text-caption text-secondary">
              Reconnect to sign in or load the latest records.
            </p>
          </div>
          <button
            type="button"
            aria-label="Dismiss offline notice"
            onClick={() => setOfflineDismissed(true)}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-tertiary transition-colors hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
