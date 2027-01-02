"use client";

import { useEffect, useEffectEvent } from "react";

export function useQuickEntry(enabled: boolean, inputId: string, selectToday: () => void) {
  const select = useEffectEvent(selectToday);
  useEffect(() => {
    if (!enabled) return;
    function jump() {
      if (window.location.hash !== "#quick-add") return;
      select();
      document.getElementById("quick-add")?.scrollIntoView({ block: "start" });
      document.getElementById(inputId)?.focus({ preventScroll: true });
    }
    jump();
    window.addEventListener("hashchange", jump);
    window.addEventListener("ledger:quick-add", jump);
    return () => {
      window.removeEventListener("hashchange", jump);
      window.removeEventListener("ledger:quick-add", jump);
    };
  }, [enabled, inputId]);
}
