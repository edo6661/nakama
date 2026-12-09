import {
  ArrowRight,
  Ban,
  BriefcaseBusiness,
  Building2,
  Check,
  Command,
  ShieldCheck,
  User,
  UserCheck,
  type LucideIcon,
} from 'lucide-react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { cn } from '@/lib/utils'

import { Reveal } from './Reveal'

type RoleKey = 'superAdmin' | 'companyAdmin' | 'hc' | 'manager' | 'employee'

interface RoleEntry {
  key: RoleKey
  icon: LucideIcon
  title: string
  scope: string
  summary: string
  can: readonly string[]
  cannot: readonly string[]
}

/** interactive role picker + rbac boundaries + merged demo cta */
export function RolesSection() {
  const { t } = useTranslation('landing')
  const { isAuthenticated } = useAuth()
  const [selectedRole, setSelectedRole] = useState<RoleKey>('superAdmin')
  const tabRefs = useRef<Partial<Record<RoleKey, HTMLButtonElement | null>>>({})

  // resolve copy with literal keys so typed i18n and unused-key checks stay accurate
  const roles: ReadonlyArray<RoleEntry> = [
    {
      key: 'superAdmin',
      icon: ShieldCheck,
      title: t('roles.superAdmin.title'),
      scope: t('roles.superAdmin.scope'),
      summary: t('roles.superAdmin.summary'),
      can: [
        t('roles.superAdmin.can.tenants'),
        t('roles.superAdmin.can.quotas'),
        t('roles.superAdmin.can.bootstrap'),
      ],
      cannot: [t('roles.superAdmin.cannot.pii'), t('roles.superAdmin.cannot.hr')],
    },
    {
      key: 'companyAdmin',
      icon: Building2,
      title: t('roles.companyAdmin.title'),
      scope: t('roles.companyAdmin.scope'),
      summary: t('roles.companyAdmin.summary'),
      can: [
        t('roles.companyAdmin.can.users'),
        t('roles.companyAdmin.can.branding'),
        t('roles.companyAdmin.can.audit'),
      ],
      cannot: [t('roles.companyAdmin.cannot.payroll'), t('roles.companyAdmin.cannot.crossTenant')],
    },
    {
      key: 'hc',
      icon: BriefcaseBusiness,
      title: t('roles.hc.title'),
      scope: t('roles.hc.scope'),
      summary: t('roles.hc.summary'),
      can: [
        t('roles.hc.can.directory'),
        t('roles.hc.can.workflows'),
        t('roles.hc.can.payroll'),
      ],
      cannot: [t('roles.hc.cannot.system'), t('roles.hc.cannot.crossTenant')],
    },
    {
      key: 'manager',
      icon: UserCheck,
      title: t('roles.manager.title'),
      scope: t('roles.manager.scope'),
      summary: t('roles.manager.summary'),
      can: [
        t('roles.manager.can.approvals'),
        t('roles.manager.can.team'),
        t('roles.manager.can.selfService'),
      ],
      cannot: [t('roles.manager.cannot.payroll'), t('roles.manager.cannot.masterData')],
    },
    {
      key: 'employee',
      icon: User,
      title: t('roles.employee.title'),
      scope: t('roles.employee.scope'),
      summary: t('roles.employee.summary'),
      can: [
        t('roles.employee.can.attendance'),
        t('roles.employee.can.requests'),
        t('roles.employee.can.payslips'),
      ],
      cannot: [t('roles.employee.cannot.peers'), t('roles.employee.cannot.admin')],
    },
  ]

  const selectRole = (key: RoleKey, moveFocus = false) => {
    setSelectedRole(key)
    const tabEl = tabRefs.current[key]
    if (!tabEl) return
    if (moveFocus) {
      tabEl.focus()
    }
    tabEl.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % roles.length
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + roles.length) % roles.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = roles.length - 1
    }

    if (nextIndex === null) return
    event.preventDefault()
    selectRole(roles[nextIndex].key, true)
  }

  return (
    <section
      id="roles"
      aria-labelledby="roles-heading"
      className="scroll-mt-16 border-b border-border bg-background"
    >
      <Reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <h2 id="roles-heading" className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            {t('roles.title')}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('roles.subtitle')}</p>
        </div>

        <div className="mt-10 overflow-hidden rounded-lg border border-border bg-card lg:grid lg:grid-cols-[17.5rem_1fr]">
          <div
            role="tablist"
            aria-label={t('roles.tablistLabel')}
            className="flex flex-nowrap overflow-x-auto border-b border-border bg-muted/40 lg:flex-col lg:overflow-x-visible lg:border-b-0 lg:border-r"
          >
            {roles.map((role, index) => {
              const Icon = role.icon
              const isSelected = selectedRole === role.key
              const tabId = `role-tab-${role.key}`

              return (
                <button
                  key={role.key}
                  ref={(el) => {
                    tabRefs.current[role.key] = el
                  }}
                  id={tabId}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => selectRole(role.key)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  className={cn(
                    'relative flex min-h-11 shrink-0 cursor-pointer items-center gap-3 px-4 py-3.5 text-left text-sm font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    'lg:w-full lg:border-b lg:border-border/60 lg:last:border-b-0',
                    isSelected
                      ? 'bg-card text-foreground after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-primary lg:after:inset-y-0 lg:after:left-0 lg:after:right-auto lg:after:border-b-0 lg:after:border-l-[3px]'
                      : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn('size-4 shrink-0', isSelected ? 'text-primary' : 'text-muted-foreground')}
                    strokeWidth={1.75}
                  />
                  <span className="whitespace-nowrap lg:whitespace-normal">{role.title}</span>
                </button>
              )
            })}
          </div>

          <div className="min-w-0">
            {roles.map((role) => {
              const Icon = role.icon
              const isSelected = selectedRole === role.key
              const tabId = `role-tab-${role.key}`
              const panelId = `role-panel-${role.key}`

              return (
                <div
                  key={role.key}
                  id={panelId}
                  role="tabpanel"
                  aria-labelledby={tabId}
                  hidden={!isSelected}
                >
                  <div className="p-5 sm:p-8">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-muted-foreground">{role.scope}</p>
                      <div className="mt-2 flex items-center gap-2.5">
                        <Icon aria-hidden="true" className="size-5 shrink-0 text-primary" strokeWidth={1.75} />
                        <h3 className="text-xl font-semibold tracking-tight text-card-foreground sm:text-2xl">
                          {role.title}
                        </h3>
                      </div>
                      <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                        {role.summary}
                      </p>
                    </div>

                    <div className="mt-6 grid gap-6 border-t border-border pt-6 md:grid-cols-2">
                      <div>
                        <h4 className="text-sm font-semibold text-card-foreground">{t('roles.canLabel')}</h4>
                        <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-muted-foreground">
                          {role.can.map((item) => (
                            <li key={item} className="flex items-start gap-2.5">
                              <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <h4 className="text-sm font-semibold text-card-foreground">{t('roles.cannotLabel')}</h4>
                        <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-muted-foreground">
                          {role.cannot.map((item) => (
                            <li key={item} className="flex items-start gap-2.5">
                              <Ban aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive-text" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="mt-8 flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">{t('roles.demoHint')}</p>
                        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <kbd className="inline-flex items-center gap-1 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                            <Command aria-hidden="true" className="size-3" />
                            <span>{t('roles.commandShortcut')}</span>
                          </kbd>
                          <span>{t('roles.commandHint')}</span>
                        </p>
                      </div>

                      <Link
                        to={isAuthenticated ? '/dashboard' : '/login'}
                        className={cn(
                          buttonVariants({ variant: 'default', size: 'lg' }),
                          'h-auto min-h-10 w-full shrink-0 justify-center py-2.5 text-center whitespace-normal sm:h-10 sm:w-auto sm:py-0 sm:whitespace-nowrap',
                        )}
                      >
                        {isAuthenticated ? t('hero.dashboardCta') : t('roles.enterAs', { role: role.title })}
                        <ArrowRight aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </Reveal>
    </section>
  )
}
