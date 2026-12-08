import { ChevronRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

/**
 * stat card with an optional header title link; inner DashboardMiniLink elements
 * in CardContent remain independently clickable without an overlapping overlay.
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
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle as="h2" className="text-sm font-medium text-muted-foreground">
          {href ? (
            <Link
              to={href}
              className="group/link inline-flex items-center gap-1 rounded-sm text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span>{title}</span>
              {linkHint ? <span className="sr-only">, {linkHint}</span> : null}
              <ChevronRight
                className="h-3.5 w-3.5 text-muted-foreground/70 transition-[color,translate] group-hover/link:translate-x-0.5 group-hover/link:text-primary"
                aria-hidden="true"
              />
            </Link>
          ) : (
            title
          )}
        </CardTitle>
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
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
      className="inline-block rounded-sm py-0.5 font-medium text-foreground underline decoration-border underline-offset-2 transition-colors hover:text-primary hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      {linkHint ? <span className="sr-only">, {linkHint}</span> : null}
    </Link>
  )
}
