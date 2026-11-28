"use client";

import { useCallback, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type ConfirmDialogRequest = {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "critical";
  onConfirm: () => void | Promise<void>;
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "primary",
  pending = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "critical";
  pending?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen && !pending) onCancel(); }}>
      <DialogContent showCloseButton={!pending} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={pending} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={variant === "critical" ? "critical" : "primary"}
            disabled={pending}
            onClick={() => void onConfirm()}
          >
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Accessible in-app modal confirmation for desktop & mobile PWA.
 * Falls back synchronously to `window.confirm` only in headless non-DOM unit test VMs.
 */
export function useConfirmDialog() {
  const [request, setRequest] = useState<ConfirmDialogRequest | null>(null);
  const [pending, setPending] = useState(false);

  const confirm = useCallback((next: ConfirmDialogRequest) => {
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
  }, []);

  const handleCancel = useCallback(() => {
    if (pending) return;
    setRequest(null);
  }, [pending]);

  const handleConfirm = useCallback(async () => {
    if (!request || pending) return;
    setPending(true);
    try {
      await request.onConfirm();
      setRequest(null);
    } finally {
      setPending(false);
    }
  }, [request, pending]);

  const dialog = request ? (
    <ConfirmDialog
      open
      title={request.title}
      description={request.description}
      confirmLabel={request.confirmLabel}
      cancelLabel={request.cancelLabel}
      variant={request.variant}
      pending={pending}
      onConfirm={handleConfirm}
      onCancel={handleCancel}
    />
  ) : null;

  return { confirm, dialog, isOpen: request !== null };
}
