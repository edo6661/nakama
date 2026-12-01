import {
  Activity,
  Building2,
  CalendarClock,
  Fingerprint,
  LayoutGrid,
  Menu,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router-dom'

import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'

export interface AppShellNavItem {
  label: string
  to?: string
  icon: typeof Activity
  badge?: string
}

const DEFAULT_NAVIGATION_ITEMS: ReadonlyArray<AppShellNavItem> = [
  { label: 'System Status', to: '/', icon: Activity },
  { label: 'Workspace Shell', icon: LayoutGrid, badge: 'Soon' },
  { label: 'Organization', icon: Building2, badge: 'Soon' },
  { label: 'Employees', icon: Users, badge: 'Soon' },
  { label: 'Attendance', icon: Fingerprint, badge: 'Soon' },
  { label: 'Leave & Shifts', icon: CalendarClock, badge: 'Soon' },
  { label: 'Payroll (HC)', icon: Wallet, badge: 'Soon' },
]

function SidebarContent({
  items,
  footer,
  onNavigate,
}: {
  items: ReadonlyArray<AppShellNavItem>
  footer?: ReactNode
  onNavigate?: () => void
}) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-3 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
          <Building2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-semibold tracking-tight">Nakama HRIS</span>
          <span className="text-xs text-muted-foreground">Enterprise Platform</span>
        </div>
      </div>

      <Separator className="bg-sidebar-border" />

      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4">
        <p className="mb-2 px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Platform
        </p>
        <ul className="flex flex-col gap-1">
          {items.map((item) => {
            const Icon = item.icon

            if (!item.to) {
              return (
                <li key={item.label}>
                  <span
                    aria-disabled="true"
                    className="flex items-center justify-between rounded-md px-3 py-2 text-sm text-muted-foreground/70"
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge ? (
                      <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                        {item.badge}
                      </Badge>
                    ) : null}
                  </span>
                </li>
              )
            }

            return (
              <li key={item.label}>
                <NavLink
                  to={item.to}
                  end
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isActive
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                        : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                    )
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>

      <Separator className="bg-sidebar-border" />

      <div className="p-4">
        {footer ?? (
          <div className="rounded-md border border-sidebar-border bg-card p-3 text-xs">
            <p className="font-medium text-card-foreground">Core Shell v0.1</p>
            <p className="mt-0.5 text-muted-foreground">
              Multi-tenant HRIS workspace ready for module integration.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export interface AppShellProps {
  children?: ReactNode
  navItems?: ReadonlyArray<AppShellNavItem>
  sidebarFooter?: ReactNode
  headerActions?: ReactNode
  workspaceTitle?: string
  workspaceBadge?: string
}

export function AppShell({
  children,
  navItems = DEFAULT_NAVIGATION_ITEMS,
  sidebarFooter,
  headerActions,
  workspaceTitle = 'Workspace',
  workspaceBadge = 'Asia/Jakarta (WIB)',
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const drawerRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideDrawerRef = useRef(false)

  useEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) {
      return
    }
    if (mobileMenuOpen && !dialog.open) {
      dialog.showModal()
    } else if (!mobileMenuOpen && dialog.open) {
      dialog.close()
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) {
      return
    }
    const handleClose = () => setMobileMenuOpen(false)
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [])

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-md"
      >
        Skip to main content
      </a>

      <div className="flex min-h-dvh">
        {/* desktop sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-sidebar-border lg:block">
          <div className="sticky top-0 h-dvh">
            <SidebarContent items={navItems} footer={sidebarFooter} />
          </div>
        </aside>

        {/* mobile navigation drawer using native modal dialog */}
        <dialog
          ref={drawerRef}
          aria-label="Mobile navigation"
          onPointerDown={(e) => {
            const el = drawerRef.current
            if (!el) return
            const rect = el.getBoundingClientRect()
            pressedOutsideDrawerRef.current =
              e.clientX < rect.left ||
              e.clientX > rect.right ||
              e.clientY < rect.top ||
              e.clientY > rect.bottom
          }}
          onPointerUp={(e) => {
            const el = drawerRef.current
            if (!el) return
            const rect = el.getBoundingClientRect()
            const outside =
              e.clientX < rect.left ||
              e.clientX > rect.right ||
              e.clientY < rect.top ||
              e.clientY > rect.bottom
            if (pressedOutsideDrawerRef.current && outside) {
              setMobileMenuOpen(false)
            }
            pressedOutsideDrawerRef.current = false
          }}
          className="m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-r border-sidebar-border bg-sidebar p-0 text-sidebar-foreground shadow-xl backdrop:bg-background/80 backdrop:backdrop-blur-xs"
        >
          <div className="relative h-full">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-3.5 right-3 z-10"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
            <SidebarContent
              items={navItems}
              footer={sidebarFooter}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </div>
        </dialog>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-card/85 px-4 backdrop-blur-sm sm:px-6">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </Button>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-foreground">{workspaceTitle}</span>
                {workspaceBadge ? (
                  <Badge variant="secondary" className="hidden sm:inline-flex">
                    {workspaceBadge}
                  </Badge>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-3">
              {headerActions}
              <ThemeToggle />
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1 p-4 focus:outline-none sm:p-6">
            <div className="mx-auto w-full max-w-6xl">{children ?? <Outlet />}</div>
          </main>
        </div>
      </div>
    </div>
  )
}
