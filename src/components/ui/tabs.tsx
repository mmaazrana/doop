'use client'

import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import * as TabsPrimitive from '@radix-ui/react-tabs'

import { cn } from '@/lib/utils'

function Tabs({ className, orientation = 'horizontal', ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn('group/tabs flex gap-2 data-horizontal:flex-col', className)}
      {...props}
    />
  )
}

export const tabWellClass = 'inline-flex items-center gap-0.5 rounded-[10px] bg-well p-0.5'
export const tabChoiceClass =
  'inline-flex items-center justify-center rounded-[8px] text-ink-faint transition-[background-color,color,box-shadow] duration-150 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand aria-selected:bg-surface aria-selected:font-medium aria-selected:text-ink aria-selected:shadow-ring dark:aria-selected:bg-paper-deep dark:aria-selected:shadow-none motion-reduce:transition-none'

const tabsListVariants = cva(cn(tabWellClass, 'group/tabs-list w-fit group-data-vertical/tabs:flex-col'), {
  variants: {
    variant: {
      default: 'h-8',
      line: 'bg-transparent',
      card: 'h-10 w-full',
    },
  },
  defaultVariants: { variant: 'default' },
})

function TabsList({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        tabChoiceClass,
        'h-full flex-1 gap-1.5 px-2 text-copy whitespace-nowrap disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        'group-data-[variant=line]/tabs-list:rounded-none group-data-[variant=line]/tabs-list:aria-selected:border-b-2 group-data-[variant=line]/tabs-list:aria-selected:border-ink group-data-[variant=line]/tabs-list:aria-selected:bg-transparent group-data-[variant=line]/tabs-list:aria-selected:shadow-none',
        className,
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn('flex-1 text-copy outline-none', className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
