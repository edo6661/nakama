import { ChevronRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

/**
 * stat card whose title link stretches over the whole card; inner DashboardMiniLink
 * elements sit above the overlay (z-10) so anchors are never nested.
 */
export function DashboardStatCard({
  title,
  icon: Icon,
  href,
  linkHint,
  children,
}: {
  title: string
  icon: LucideIcon
  /** null/undefined renders a static card (role cannot open the target route) */
  href?: string | null
  /** screen-reader suffix describing the destination, e.g. "view active employees" */
  linkHint?: string
  children: ReactNode
}) {
  return (
    <Card
      className={cn(
        href &&
          'group relative transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-md has-[[data-card-link]:focus-visible]:ring-2 has-[[data-card-link]:focus-visible]:ring-ring has-[[data-card-link]:focus-visible]:ring-offset-2 has-[[data-card-link]:focus-visible]:ring-offset-background',
      )}
    >
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {href ? (
            <Link
              to={href}
              data-card-link=""
              className="outline-none after:absolute after:inset-0 after:rounded-lg"
            >
              {title}
              {linkHint ? <span className="sr-only">, {linkHint}</span> : null}
            </Link>
          ) : (
            title
          )}
        </CardTitle>
        <span className="flex items-center gap-1 text-muted-foreground">
          <Icon className="h-4 w-4" aria-hidden="true" />
          {href ? (
            <ChevronRight
              className="h-4 w-4 text-muted-foreground/60 transition-[color,translate] group-hover:translate-x-0.5 group-hover:text-foreground"
              aria-hidden="true"
            />
          ) : null}
        </span>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

/** inline drill-down link for mini-stats; plain text when the role cannot open the target */
export function DashboardMiniLink({
  href,
  linkHint,
  children,
}: {
  href?: string | null
  linkHint?: string
  /** optional so <Trans components> can inject the translated link text */
  children?: ReactNode
}) {
  if (!href) {
    return <span>{children}</span>
  }
  return (
    <Link
      to={href}
      className="relative z-10 rounded-sm font-medium text-foreground underline decoration-border underline-offset-2 transition-colors hover:text-primary hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      {linkHint ? <span className="sr-only">, {linkHint}</span> : null}
    </Link>
  )
}
