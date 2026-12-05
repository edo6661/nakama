import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  Loader2,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  DEMO_ACCOUNT_PASSWORD,
  DEMO_ACCOUNTS,
  type DemoAccount,
} from '@/features/auth/constants/demoAccounts'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { AuthUser } from '@/features/auth/types/auth.types'
import { ApiRequestError } from '@/lib/api'
import { cn } from '@/lib/utils'

const PERSONA_ICONS: Record<DemoAccount['id'], typeof ShieldCheck> = {
  'super-admin': ShieldCheck,
  admin: Building2,
  hc: BriefcaseBusiness,
  manager: UserCheck,
  employee: User,
}

export interface DemoQuickSwitcherProps {
  onStart?: () => void
  onSuccess?: (user: AuthUser) => void
  onError?: () => void
}

export function DemoQuickSwitcher({ onStart, onSuccess, onError }: DemoQuickSwitcherProps) {
  const { login, isLoggingIn } = useAuth()
  const [activePersonaId, setActivePersonaId] = useState<DemoAccount['id'] | null>(null)

  const handleQuickLogin = async (account: DemoAccount) => {
    onStart?.()
    setActivePersonaId(account.id)
    try {
      const response = await login({
        email: account.email,
        password: account.password,
      })
      toast.success(`Signed in as ${account.label}`, {
        description: account.scopeSummary,
      })
      onSuccess?.(response.user)
    } catch (err) {
      onError?.()
      if (err instanceof ApiRequestError) {
        if (err.status === null) {
          toast.error('Backend server is unreachable', {
            description:
              'Ensure the API server is running and demo accounts have been seeded before using Quick Login.',
          })
        } else if (err.status === 401 || err.status === 404) {
          toast.error('Demo account is not seeded yet', {
            description: `Credentials for ${account.email} are not registered. Run the backend seeder first.`,
          })
        } else {
          toast.error('Quick Login failed', {
            description: err.message,
          })
        }
      } else {
        toast.error('Quick Login failed', {
          description: 'An unexpected error occurred.',
        })
      }
    } finally {
      setActivePersonaId(null)
    }
  }

  return (
    <Card className="h-full border-border bg-card">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary" className="w-fit">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Portfolio Quick-Login
          </Badge>
          <span className="text-xs text-muted-foreground">1-Click Role Switcher</span>
        </div>
        <CardTitle className="mt-1 text-xl">Instant Multi-Role Evaluation</CardTitle>
        <CardDescription>
          Select any persona below to sign in immediately and verify RBAC boundaries, tenant
          isolation, and Payroll access controls without retyping credentials.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-2.5">
        {DEMO_ACCOUNTS.map((account) => {
          const Icon = PERSONA_ICONS[account.id]
          const isThisLoading = isLoggingIn && activePersonaId === account.id

          return (
            <button
              key={account.id}
              type="button"
              disabled={isLoggingIn}
              onClick={() => {
                void handleQuickLogin(account)
              }}
              className={cn(
                'group flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-background p-3.5 text-left transition-colors',
                'hover:border-primary/40 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                'disabled:cursor-not-allowed disabled:opacity-60',
              )}
            >
              <div className="flex min-w-0 items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-foreground transition-colors group-hover:border-primary/30 group-hover:bg-primary/10 group-hover:text-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{account.label}</span>
                    <Badge variant={account.badgeVariant} className="px-2 py-0 text-[10px]">
                      {account.roleLabel}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{account.scopeSummary}</p>
                  <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground/85">
                    {account.email}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary">
                {isThisLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                ) : (
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                )}
              </div>
            </button>
          )
        })}
      </CardContent>

      <CardFooter className="border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">
          Shared dev/demo password:{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
            {DEMO_ACCOUNT_PASSWORD}
          </code>
        </p>
      </CardFooter>
    </Card>
  )
}
