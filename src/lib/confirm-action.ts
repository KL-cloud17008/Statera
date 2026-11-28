import { useRef, useState } from "react";

export type ConfirmActionRequest = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "critical";
  onConfirm: () => void | Promise<void>;
};

/**
 * State controller for ConfirmDialog using only `useState` + `useRef` so both
 * browser DOM and lightweight hook-VM test harnesses execute identically.
 */
export function useConfirmAction() {
  const [request, setRequest] = useState<ConfirmActionRequest | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  function requestConfirm(next: ConfirmActionRequest) {
    if (typeof document === "undefined" || !document.body) {
      if (typeof window !== "undefined" && typeof window.confirm === "function") {
        if (window.confirm(next.description)) {
          void next.onConfirm();
        }
      } else {
        void next.onConfirm();
      }
      return;
    }
    setRequest(next);
  }

  function cancelConfirm() {
    if (inFlight.current) return;
    setRequest(null);
  }

  async function acceptConfirm() {
    if (!request || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      await request.onConfirm();
      setRequest(null);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return {
    request,
    pending,
    requestConfirm,
    cancelConfirm,
    acceptConfirm,
  };
}
