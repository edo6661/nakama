import {
  CornerDownLeft,
  Globe,
  Loader2,
  Monitor,
  Moon,
  Search,
  Sun,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import type { AppShellNavGroup } from '@/components/layout/AppShell'
import { useTheme } from '@/components/layout/ThemeProvider'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { AuthUser } from '@/features/auth/types/auth.types'
import { isPathAllowedForUser } from '@/features/auth/utils/getPostLoginRedirect'
import { useEmployeesQuery } from '@/features/employees/hooks/useEmployees'
import { changeAppLanguage } from '@/i18n'
import { cn } from '@/lib/utils'

interface PaletteItem {
  id: string
  group: 'navigation' | 'employees' | 'actions'
  label: string
  meta?: string
  icon: LucideIcon
  keywords: string
  onSelect: () => void
}

export interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  navGroups: ReadonlyArray<AppShellNavGroup>
  user: AuthUser | null
}

const EMPLOYEE_SEARCH_DEBOUNCE_MS = 250
const EMPLOYEE_SEARCH_MIN_CHARS = 2
const EMPLOYEE_SEARCH_LIMIT = 6

export function CommandPalette({ open, onOpenChange, navGroups, user }: CommandPaletteProps) {
  const { t } = useTranslation('shell')
  const navigate = useNavigate()
  const { setTheme } = useTheme()
  const listboxId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        setQuery('')
        setDebouncedQuery('')
        setActiveIndex(0)
      }
      onOpenChange(nextOpen)
    },
    [onOpenChange],
  )

  // global ctrl+k / cmd+k shortcut across all authenticated routes
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) {
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        handleOpenChange(!open)
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => window.removeEventListener('keydown', handleGlobalKeyDown)
  }, [open, handleOpenChange])

  // focus search input when palette opens
  useEffect(() => {
    if (!open) {
      return
    }
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [open])

  // debounce employee search to avoid firing queries on every keystroke
  useEffect(() => {
    if (!open) {
      return
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim())
    }, EMPLOYEE_SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [query, open])

  // only admin and hc may access the employee directory
  const canSearchEmployees = Boolean(user && isPathAllowedForUser(user, '/employees'))
  const trimmedQuery = query.trim()
  const isDebouncingEmployeeSearch =
    open &&
    canSearchEmployees &&
    trimmedQuery.length >= EMPLOYEE_SEARCH_MIN_CHARS &&
    debouncedQuery !== trimmedQuery
  const shouldSearchEmployees =
    open && canSearchEmployees && debouncedQuery.length >= EMPLOYEE_SEARCH_MIN_CHARS

  const employeesQuery = useEmployeesQuery(
    { search: debouncedQuery, limit: EMPLOYEE_SEARCH_LIMIT },
    shouldSearchEmployees,
  )
  const isSearchingEmployees =
    isDebouncingEmployeeSearch || (shouldSearchEmployees && employeesQuery.isFetching)

  const navItems = useMemo<PaletteItem[]>(() => {
    if (!user) {
      return []
    }
    const items: PaletteItem[] = []
    for (const group of navGroups) {
      const groupLabel = t(group.labelKey)
      for (const item of group.items) {
        if (!item.to || !isPathAllowedForUser(user, item.to)) {
          continue
        }
        const targetPath = item.to
        const label = t(item.labelKey)
        items.push({
          id: `nav:${targetPath}`,
          group: 'navigation',
          label,
          meta: groupLabel,
          icon: item.icon,
          keywords: `${label} ${groupLabel} ${targetPath}`.toLowerCase(),
          onSelect: () => {
            navigate(targetPath)
          },
        })
      }
    }
    return items
  }, [navGroups, user, t, navigate])

  const actionItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [
      {
        id: 'action:theme-light',
        group: 'actions',
        label: t('commandPalette.actions.themeLight'),
        icon: Sun,
        keywords: `${t('commandPalette.actions.themeLight')} theme light`.toLowerCase(),
        onSelect: () => setTheme('light'),
      },
      {
        id: 'action:theme-dark',
        group: 'actions',
        label: t('commandPalette.actions.themeDark'),
        icon: Moon,
        keywords: `${t('commandPalette.actions.themeDark')} theme dark`.toLowerCase(),
        onSelect: () => setTheme('dark'),
      },
      {
        id: 'action:theme-system',
        group: 'actions',
        label: t('commandPalette.actions.themeSystem'),
        icon: Monitor,
        keywords: `${t('commandPalette.actions.themeSystem')} theme system`.toLowerCase(),
        onSelect: () => setTheme('system'),
      },
      {
        id: 'action:lang-en',
        group: 'actions',
        label: t('commandPalette.actions.langEn'),
        icon: Globe,
        keywords: `${t('commandPalette.actions.langEn')} language english en`.toLowerCase(),
        onSelect: () => {
          void changeAppLanguage('en')
        },
      },
      {
        id: 'action:lang-id',
        group: 'actions',
        label: t('commandPalette.actions.langId'),
        icon: Globe,
        keywords: `${t('commandPalette.actions.langId')} language bahasa indonesia id`.toLowerCase(),
        onSelect: () => {
          void changeAppLanguage('id')
        },
      },
    ]
    return items
  }, [t, setTheme])

  const queryTokens = useMemo(() => {
    const normalized = trimmedQuery.toLowerCase()
    return normalized ? normalized.split(/\s+/).filter(Boolean) : []
  }, [trimmedQuery])

  const filteredNavItems = useMemo(() => {
    if (queryTokens.length === 0) {
      return navItems
    }
    return navItems.filter((item) => queryTokens.every((token) => item.keywords.includes(token)))
  }, [navItems, queryTokens])

  const filteredActionItems = useMemo(() => {
    if (queryTokens.length === 0) {
      return actionItems
    }
    return actionItems.filter((item) => queryTokens.every((token) => item.keywords.includes(token)))
  }, [actionItems, queryTokens])

  const employeeItems = useMemo<PaletteItem[]>(() => {
    if (!shouldSearchEmployees || !employeesQuery.data?.items.length) {
      return []
    }
    return employeesQuery.data.items.map((employee) => ({
      id: `employee:${employee.id}`,
      group: 'employees',
      label: employee.full_name,
      meta: t('commandPalette.employeeMeta', {
        nik: employee.nik,
        department: employee.department_name,
      }),
      icon: UserRound,
      keywords: `${employee.full_name} ${employee.nik} ${employee.department_name}`.toLowerCase(),
      onSelect: () => {
        navigate(`/employees/${employee.id}`)
      },
    }))
  }, [shouldSearchEmployees, employeesQuery.data, t, navigate])

  const flatItems = useMemo<PaletteItem[]>(
    () => [...filteredNavItems, ...employeeItems, ...filteredActionItems],
    [filteredNavItems, employeeItems, filteredActionItems],
  )

  const clampedActiveIndex = flatItems.length === 0 ? -1 : Math.min(activeIndex, flatItems.length - 1)
  const activeItem = clampedActiveIndex >= 0 ? flatItems[clampedActiveIndex] : undefined

  useEffect(() => {
    if (!activeItem) {
      return
    }
    itemRefs.current[activeItem.id]?.scrollIntoView({ block: 'nearest' })
  }, [activeItem])

  const handleSelectItem = (item: PaletteItem) => {
    handleOpenChange(false)
    item.onSelect()
  }

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length)
      }
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length)
      }
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      if (flatItems.length > 0) {
        setActiveIndex(flatItems.length - 1)
      }
      return
    }
    if (event.key === 'Enter' && activeItem) {
      event.preventDefault()
      handleSelectItem(activeItem)
    }
  }

  const sections: ReadonlyArray<{
    key: PaletteItem['group']
    heading: string
    items: PaletteItem[]
  }> = [
    { key: 'navigation', heading: t('commandPalette.groups.navigation'), items: filteredNavItems },
    { key: 'employees', heading: t('commandPalette.groups.employees'), items: employeeItems },
    { key: 'actions', heading: t('commandPalette.groups.actions'), items: filteredActionItems },
  ]

  const indexById = useMemo(() => {
    const map = new Map<string, number>()
    flatItems.forEach((item, index) => {
      map.set(item.id, index)
    })
    return map
  }, [flatItems])

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[calc(100vw-1.5rem)] max-w-xl overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">{t('commandPalette.title')}</DialogTitle>

        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-activedescendant={activeItem ? `${listboxId}-${activeItem.id}` : undefined}
            aria-label={t('commandPalette.searchLabel')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={t('commandPalette.placeholder')}
            className="h-6 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {isSearchingEmployees ? (
            <Loader2
              className="h-4 w-4 shrink-0 animate-spin text-muted-foreground"
              aria-label={t('commandPalette.status.searchingEmployees')}
            />
          ) : null}
        </div>

        <div
          id={listboxId}
          role="listbox"
          aria-label={t('commandPalette.resultsLabel')}
          className="max-h-[55dvh] overflow-y-auto p-2"
        >
          {shouldSearchEmployees && employeesQuery.isError ? (
            <p className="px-2.5 py-2 text-xs text-destructive">
              {t('commandPalette.status.employeeSearchError')}
            </p>
          ) : null}

          {flatItems.length === 0 && !isSearchingEmployees ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              {t('commandPalette.status.empty')}
            </p>
          ) : null}

          {sections.map((section) => {
            if (section.items.length === 0) {
              return null
            }
            return (
              <div key={section.key} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {section.heading}
                </div>
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const Icon = item.icon
                    const itemIndex = indexById.get(item.id) ?? -1
                    const isActive = itemIndex === clampedActiveIndex

                    return (
                      <button
                        key={item.id}
                        id={`${listboxId}-${item.id}`}
                        ref={(el) => {
                          itemRefs.current[item.id] = el
                        }}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => {
                          if (itemIndex >= 0) {
                            setActiveIndex(itemIndex)
                          }
                        }}
                        onClick={() => handleSelectItem(item)}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm transition-colors cursor-pointer',
                          isActive
                            ? 'bg-accent text-accent-foreground'
                            : 'text-foreground hover:bg-accent/60',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className="h-4 w-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium">{item.label}</span>
                        </span>
                        {item.meta ? (
                          <span className="shrink-0 truncate text-xs text-muted-foreground">
                            {item.meta}
                          </span>
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>

        <div className="hidden items-center justify-between border-t border-border bg-muted/40 px-3.5 py-2 text-[11px] text-muted-foreground sm:flex">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">
                ↑↓
              </kbd>
              <span>{t('commandPalette.hints.navigate')}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="inline-flex items-center rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">
                <CornerDownLeft className="h-2.5 w-2.5" aria-hidden="true" />
              </kbd>
              <span>{t('commandPalette.hints.select')}</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">
              {t('commandPalette.hints.escKey')}
            </kbd>
            <span>{t('commandPalette.hints.close')}</span>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
