"use client"

import type { ReactNode } from "react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export interface ViewTab<T extends string> {
  value: T
  label: string
  /** How much is waiting there. Left out at zero, which needs no number. */
  count?: number
}

interface ViewTabsProps<T extends string> {
  label: string
  tabs: readonly ViewTab<T>[]
  value: T
  onValueChange: (value: T) => void
  /** The chosen view. */
  children: ReactNode
}

/**
 * The views of a list page (`/tasks`): underlined words on one line over the
 * list, instead of a tile for each.
 */
export function ViewTabs<T extends string>({ label, tabs, value, onValueChange, children }: ViewTabsProps<T>) {
  return (
    <Tabs value={value} onValueChange={(next) => onValueChange(next as T)} className="gap-0">
      <TabsList
        variant="line"
        aria-label={label}
        className="w-full justify-start gap-0 overflow-x-auto border-b p-0 group-data-horizontal/tabs:h-11 sm:gap-1"
      >
        {tabs.map((tab) => (
          <TabsTrigger
            key={tab.value}
            value={tab.value}
            className="h-full flex-none rounded-none px-2.5 text-[0.9375rem] text-muted-foreground after:rounded-t-full after:bg-primary group-data-horizontal/tabs:after:inset-x-1.5 group-data-horizontal/tabs:after:bottom-0 group-data-horizontal/tabs:after:h-[3px] data-active:font-semibold data-active:text-primary dark:data-active:text-primary"
          >
            {tab.label}
            {Boolean(tab.count) && <span className="font-normal tabular-nums opacity-85">{tab.count}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={value}>{children}</TabsContent>
    </Tabs>
  )
}
