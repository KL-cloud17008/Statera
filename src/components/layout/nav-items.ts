import {
  Activity,
  BarChart3,
  CalendarDays,
  ListChecks,
  Footprints,
  History,
  LayoutDashboard,
  PersonStanding,
  Scale,
  Settings,
  type LucideIcon,
} from "lucide-react";

export const NAV_ITEMS: Array<{
  label: string;
  href: string;
  icon: LucideIcon;
}> = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Training", href: "/workout", icon: ListChecks },
  { label: "Weekly plan", href: "/workout/plan", icon: CalendarDays },
  { label: "History", href: "/workout/history", icon: History },
  { label: "Analytics", href: "/workout/analytics", icon: BarChart3 },
  { label: "Mobility", href: "/mobility", icon: PersonStanding },
  { label: "Flexibility & Balance", href: "/flexibility-balance", icon: Activity },
  { label: "Steps", href: "/steps", icon: Footprints },
  { label: "Weight", href: "/weight", icon: Scale },
  { label: "Settings", href: "/settings", icon: Settings },
];

export function currentNavItem(pathname: string) {
  // History and analytics share a prefix with Training. Prefer the most specific match.
  return NAV_ITEMS.reduce((best, item) =>
    item.href.length > best.href.length && (pathname === item.href || pathname.startsWith(item.href + "/"))
      ? item : best, NAV_ITEMS[0]);
}
