"use client"

import type { ReactNode } from "react"
import { MoreHorizontal } from "lucide-react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

interface MoreMenuProps {
  /** Names the button, e.g. "More for Groceries". */
  label: string
  disabled?: boolean
  /** `DropdownMenuItem`s. */
  children: ReactNode
}

/** The "..." button and its menu, sized for a thumb. */
export function MoreMenu({ label, disabled = false, children }: MoreMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={label}
        className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted data-popup-open:text-foreground"
      >
        <MoreHorizontal className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56 rounded-xl [&_[data-slot=dropdown-menu-item]]:min-h-11 [&_[data-slot=dropdown-menu-item]]:gap-2.5 [&_[data-slot=dropdown-menu-item]]:px-2.5 [&_[data-slot=dropdown-menu-item]]:text-[0.9375rem]"
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
