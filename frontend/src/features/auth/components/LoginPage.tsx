import { Building2, CheckCircle2, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { DemoQuickSwitcher } from '@/features/auth/components/DemoQuickSwitcher'
import { LoginForm } from '@/features/auth/components/LoginForm'
import { useAuth } from '@/features/auth/hooks/useAuth'

interface RedirectLocationState {
  from?: {
    pathname?: string
    search?: string
  }
}

export function LoginPage() {
  const { isAuthenticated, isLoading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [forceRootRedirect, setForceRootRedirect] = useState(false)

  const fromLocation = (location.state as RedirectLocationState | null)?.from
  const redirectTo =
    !forceRootRedirect && fromLocation?.pathname && fromLocation.pathname !== '/login'
      ? `${fromLocation.pathname}${fromLocation.search ?? ''}`
      : '/'

  if (isAuthenticated && !isLoading) {
    return <Navigate to={redirectTo} replace />
  }

  const handleLoginSuccess = () => {
    navigate(redirectTo, { replace: true })
  }

  const handleDemoLoginStart = () => {
    setForceRootRedirect(true)
  }

  const handleDemoLoginSuccess = () => {
    navigate('/', { replace: true })
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-semibold tracking-tight">Nakama HRIS</span>
              <span className="text-xs text-muted-foreground">
                Multi-Tenant Enterprise HR Platform
              </span>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-col justify-center px-4 py-8 sm:px-6 lg:py-12">
        <div className="grid items-start gap-6 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-5">
            <Card>
              <CardHeader>
                <div className="mb-1 flex items-center gap-2">
                  <Badge variant="outline">
                    <LockKeyhole className="h-3 w-3" aria-hidden="true" />
                    JWT + Tenant Isolation
                  </Badge>
                </div>
                <CardTitle className="text-2xl font-bold tracking-tight">
                  Sign in to Nakama HRIS
                </CardTitle>
                <CardDescription>
                  Enter your company credentials or choose a demo persona on the right for
                  instant exploration.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <LoginForm onSuccess={handleLoginSuccess} />

                <Separator className="my-5" />

                <ul className="flex flex-col gap-2 text-xs text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                    <span>Strict tenant data isolation enforced via JWT company context</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                    <span>PPh 21 TER (PP 58/2023) &amp; BPJS Cap payroll exclusive to HC</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>Company Admin is blocked from Payroll routes and data</span>
                  </li>
                </ul>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-7">
            <DemoQuickSwitcher
              onStart={handleDemoLoginStart}
              onSuccess={handleDemoLoginSuccess}
            />
          </div>
        </div>
      </main>
    </div>
  )
}
