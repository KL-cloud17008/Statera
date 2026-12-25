import { useEffect, type RefObject } from "react";

// Android can resize the layout viewport or just the visual viewport.
// Move an obscured row by the minimum distance needed to show it and Save.
export function revealEntry(container: HTMLElement | null) {
  const row = container?.querySelector?.(".entry-fields");
  if (!container || !row) return;
  const view = window.visualViewport;
  const top = view?.offsetTop ?? 0;
  const bottom = top + (view?.height ?? window.innerHeight);
  const dialog = container.closest<HTMLElement>('[role="dialog"]');
  const header = document.querySelector(".app-mobile-top");
  const dock = document.querySelector(".session-dock, .app-tabs");
  const headerEdge = header && getComputedStyle(header).position === "sticky"
    ? header.getBoundingClientRect().bottom : 0;
  const dockEdge = dock && getComputedStyle(dock).position === "fixed" && dock.getClientRects().length
    ? dock.getBoundingClientRect().top : window.innerHeight;
  const min = Math.max(top, dialog?.getBoundingClientRect().top ?? headerEdge) + 8;
  const max = Math.min(bottom, dialog?.getBoundingClientRect().bottom ?? dockEdge) - 8;
  const box = row.getBoundingClientRect();
  const focus = container.contains(document.activeElement) ? document.activeElement?.getBoundingClientRect() : null;
  let start = Math.min(focus?.top ?? box.top, box.top);
  const end = Math.max(focus?.bottom ?? box.bottom, box.bottom);
  // Returning from the index should reveal the name too, when there's room.
  const heading = container.querySelector(".exercise-selector")?.getBoundingClientRect();
  if (heading && start < min && end - heading.top <= max - min) start = heading.top;
  const delta = end > max ? end - max : start < min ? start - min : 0;
  if (delta) (dialog ?? window).scrollBy({ top: delta, behavior: "instant" });
}

export function useEntryViewport(form: RefObject<HTMLFormElement | null>) {
  useEffect(() => {
    const element = form.current;
    if (!element?.addEventListener) return;
    const view = window.visualViewport;
    const height = () => view?.height ?? window.innerHeight;
    let origin: { y: number; width: number; height: number } | null = null;
    let movedByUser = false;

    const focus = () => {
      if (!element.querySelector("input:focus,select:focus")) return;
      if (!element.hasAttribute("data-keyboard")) {
        origin = { y: window.scrollY, width: window.innerWidth, height: height() };
        movedByUser = false;
      }
      revealEntry(element);
    };
    const resize = () => {
      if (!origin || (!element.hasAttribute("data-keyboard") && !element.contains(document.activeElement))) return;
      const rotated = origin.width !== window.innerWidth;
      const keyboardOpen = !rotated && height() < origin.height - 100;
      const wasOpen = element.hasAttribute("data-keyboard");
      element.toggleAttribute("data-keyboard", keyboardOpen);
      if (rotated || (wasOpen && !keyboardOpen)) {
        // Never fight a deliberate scroll or change of orientation.
        if (!rotated && !movedByUser && !element.closest('[role="dialog"]')) {
          window.scrollTo({ top: origin.y, behavior: "instant" });
        }
        origin = null;
      } else if (element.contains(document.activeElement)) {
        revealEntry(element);
      }
    };
    const manual = () => { movedByUser = true; };
    element.addEventListener("focusin", focus);
    view?.addEventListener("resize", resize);
    window.addEventListener("resize", resize);
    window.addEventListener("touchmove", manual, { passive: true });
    window.addEventListener("wheel", manual, { passive: true });
    return () => {
      element.removeEventListener("focusin", focus);
      view?.removeEventListener("resize", resize);
      window.removeEventListener("resize", resize);
      window.removeEventListener("touchmove", manual);
      window.removeEventListener("wheel", manual);
    };
  }, [form]);
}
