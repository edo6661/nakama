import { BookOpenText, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

const GITHUB_DOCS_BASE = 'https://github.com/edo6661/nakama/blob/main/docs'

const DOC_LINKS = [
  { key: 'prd', href: `${GITHUB_DOCS_BASE}/prd_nakama_hris_portfolio.md` },
  { key: 'diagrams', href: `${GITHUB_DOCS_BASE}/prd_diagrams.md` },
  { key: 'openapi', href: `${GITHUB_DOCS_BASE}/openapi.yaml` },
] as const

type PrdTab = 'architecture' | 'modules' | 'lifecycle' | 'docs'

const TABS: readonly PrdTab[] = ['architecture', 'modules', 'lifecycle', 'docs']

const ARCHITECTURE_POINTS = ['cleanArch', 'tenantIsolation', 'storage', 'aiSidecar'] as const
const ROLE_POINTS = ['superAdmin', 'admin', 'hc', 'employee'] as const
const MODULE_POINTS = [
  'attendance',
  'leave',
  'payroll',
  'recruitment',
  'kpi',
  'lifecycleOps',
] as const
const LIFECYCLE_POINTS = ['hiring', 'dailyOps', 'payrollClose', 'offboard'] as const
const COMPLIANCE_POINTS = ['pph21', 'bpjs', 'alpha', 'audit'] as const

export function PrdOverviewDialog() {
  const { t } = useTranslation('landing')
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<PrdTab>('architecture')

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setTab('architecture')
        }
      }}
    >
      <DialogTrigger
        className={cn(
          'inline-flex h-8 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground shadow-xs',
          'transition-colors hover:bg-accent hover:text-accent-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'pointer-coarse:min-h-11',
        )}
      >
        <BookOpenText className="size-3.5" aria-hidden="true" />
        {t('architecture.prd.trigger')}
      </DialogTrigger>

      {/* single child avoids DialogContent gap-4 seams; max-h on shell enables inner scroll */}
      <DialogContent className="w-[calc(100%-1.5rem)] max-w-3xl overflow-hidden p-0 sm:w-[calc(100%-2rem)]">
        <div className="flex max-h-[min(90dvh,44rem)] flex-col">
          <div className="shrink-0 border-b border-border px-5 pt-5 pb-4 sm:px-6">
            <DialogHeader>
              <DialogTitle>{t('architecture.prd.title')}</DialogTitle>
              <DialogDescription>{t('architecture.prd.description')}</DialogDescription>
            </DialogHeader>

            <div
              role="tablist"
              aria-label={t('architecture.prd.tabsLabel')}
              className="mt-4 flex gap-1 overflow-x-auto pb-0.5"
            >
              {TABS.map((key) => {
                const selected = tab === key
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    id={`prd-tab-${key}`}
                    aria-controls={`prd-panel-${key}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setTab(key)}
                    onKeyDown={(event) => {
                      const index = TABS.indexOf(key)
                      if (index < 0) {
                        return
                      }
                      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                        event.preventDefault()
                        const delta = event.key === 'ArrowRight' ? 1 : -1
                        const next = TABS[(index + delta + TABS.length) % TABS.length]
                        setTab(next)
                        queueMicrotask(() => {
                          document.getElementById(`prd-tab-${next}`)?.focus()
                        })
                      } else if (event.key === 'Home') {
                        event.preventDefault()
                        setTab(TABS[0])
                        queueMicrotask(() => {
                          document.getElementById(`prd-tab-${TABS[0]}`)?.focus()
                        })
                      } else if (event.key === 'End') {
                        event.preventDefault()
                        const last = TABS[TABS.length - 1]
                        setTab(last)
                        queueMicrotask(() => {
                          document.getElementById(`prd-tab-${last}`)?.focus()
                        })
                      }
                    }}
                    className={cn(
                      'shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors pointer-coarse:min-h-11',
                      selected
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                    )}
                  >
                    {t(`architecture.prd.tabs.${key}`)}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
            {tab === 'architecture' ? (
              <section
                role="tabpanel"
                id="prd-panel-architecture"
                aria-labelledby="prd-tab-architecture"
                className="space-y-4"
              >
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t('architecture.prd.architecture.intro')}
                </p>
                <ul className="space-y-3">
                  {ARCHITECTURE_POINTS.map((key) => (
                    <li key={key} className="rounded-md border border-border bg-muted/30 px-3.5 py-3">
                      <p className="text-sm font-semibold text-foreground">
                        {t(`architecture.prd.architecture.points.${key}.title`)}
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                        {t(`architecture.prd.architecture.points.${key}.body`)}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {tab === 'modules' ? (
              <section
                role="tabpanel"
                id="prd-panel-modules"
                aria-labelledby="prd-tab-modules"
                className="space-y-5"
              >
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    {t('architecture.prd.modules.rolesTitle')}
                  </h3>
                  <ul className="mt-3 space-y-2.5">
                    {ROLE_POINTS.map((key) => (
                      <li key={key} className="text-sm leading-relaxed text-muted-foreground">
                        <span className="font-medium text-foreground">
                          {t(`architecture.prd.modules.roles.${key}.label`)}
                        </span>
                        {' — '}
                        {t(`architecture.prd.modules.roles.${key}.body`)}
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    {t('architecture.prd.modules.modulesTitle')}
                  </h3>
                  <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    {MODULE_POINTS.map((key) => (
                      <li key={key} className="rounded-md border border-border px-3 py-2.5">
                        <p className="text-sm font-medium text-foreground">
                          {t(`architecture.prd.modules.items.${key}.title`)}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                          {t(`architecture.prd.modules.items.${key}.body`)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            ) : null}

            {tab === 'lifecycle' ? (
              <section
                role="tabpanel"
                id="prd-panel-lifecycle"
                aria-labelledby="prd-tab-lifecycle"
                className="space-y-5"
              >
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    {t('architecture.prd.lifecycle.title')}
                  </h3>
                  <ol className="mt-3 space-y-2.5">
                    {LIFECYCLE_POINTS.map((key, index) => (
                      <li key={key} className="flex gap-3 text-sm leading-relaxed text-muted-foreground">
                        <span className="mt-0.5 font-mono text-xs tabular-nums text-foreground">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span>
                          <span className="font-medium text-foreground">
                            {t(`architecture.prd.lifecycle.steps.${key}.title`)}
                          </span>
                          {' — '}
                          {t(`architecture.prd.lifecycle.steps.${key}.body`)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    {t('architecture.prd.compliance.title')}
                  </h3>
                  <ul className="mt-3 space-y-2.5">
                    {COMPLIANCE_POINTS.map((key) => (
                      <li key={key} className="rounded-md border border-border px-3.5 py-3">
                        <p className="text-sm font-medium text-foreground">
                          {t(`architecture.prd.compliance.points.${key}.title`)}
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                          {t(`architecture.prd.compliance.points.${key}.body`)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            ) : null}

            {tab === 'docs' ? (
              <section
                role="tabpanel"
                id="prd-panel-docs"
                aria-labelledby="prd-tab-docs"
                className="space-y-4"
              >
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t('architecture.prd.docs.intro')}
                </p>
                <ul className="space-y-2.5">
                  {DOC_LINKS.map(({ key, href }) => (
                    <li key={key}>
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-3 rounded-md border border-border px-3.5 py-3 text-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>
                          <span className="font-medium text-foreground">
                            {t(`architecture.prd.docs.links.${key}.label`)}
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground sm:text-sm">
                            {t(`architecture.prd.docs.links.${key}.body`)}
                          </span>
                        </span>
                        <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <div className="shrink-0 border-t border-border px-5 py-3 sm:px-6">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => setOpen(false)}
            >
              {t('architecture.prd.close')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
