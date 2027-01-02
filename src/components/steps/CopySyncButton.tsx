"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function CopySyncButton({ label, path, code }: { label: string; path?: string; code?: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(code ?? new URL(path ?? "/steps/connect", window.location.origin).href);
      toast.success(code ? "Pairing code copied" : "Link copied");
    } catch {
      toast.error("Clipboard unavailable. Allow clipboard access to copy.");
    }
  }
  return <Button type="button" variant="secondary" className="min-h-11" onClick={copy}>{label}</Button>;
}
