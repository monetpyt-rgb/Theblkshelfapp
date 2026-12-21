"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"

// The standalone iOS app uses a translucent status bar. Keep every toast
// below the safe-area AND the app header, including Sonner's mobile breakpoint.
const safeOffset = {
  top: "calc(env(safe-area-inset-top, 0px) + 5rem)",
  left: "max(16px, calc(env(safe-area-inset-left, 0px) + 12px))",
  right: "max(16px, calc(env(safe-area-inset-right, 0px) + 12px))",
  bottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)",
}
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      offset={safeOffset}
      mobileOffset={safeOffset}
      duration={5000}
      closeButton
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
