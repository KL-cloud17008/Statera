"use client";

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useTheme } from "@/components/layout/ThemeProvider";

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme}
      className="toaster group"
      mobileOffset={{ top: "calc(0.75rem + env(safe-area-inset-top))", left: 16, right: 16 }}
      position="top-center"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "rounded-panel border border-rule bg-overlay px-4 py-3 text-row text-primary shadow-overlay",
          title: "text-row font-medium text-primary",
          success: "[&_[data-icon]]:text-accent",
          error: "[&_[data-icon]]:text-critical",
          warning: "[&_[data-icon]]:text-ember",
          description: "text-caption text-secondary",
          actionButton:
            "!min-h-touch !rounded-control !bg-accent !px-3 !py-1.5 !text-caption !font-semibold !text-on-accent hover:!opacity-90",
        },
      }}
      /* Sonner reads these from its own inline scope. They previously pointed
         at --popover/--popover-foreground/--border, none of which exist as
         custom properties here (only the --color-* theme keys do), so every
         toast fell back to Sonner's stock white. */
      style={
        {
          "--normal-bg": "var(--surface-overlay)",
          "--normal-text": "var(--text-primary)",
          "--normal-border": "var(--rule)",
          "--border-radius": "var(--radius-md)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
