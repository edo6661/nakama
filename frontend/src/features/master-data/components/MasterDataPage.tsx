import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import {
  Building2,
  CalendarCheck,
  CalendarDays,
  Clock,
  MapPin,
  Network,
  RefreshCw,
  Users,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { BranchesTab } from '@/features/master-data/components/BranchesTab'
import { HolidaysTab } from '@/features/master-data/components/HolidaysTab'
import { LeaveTypesTab } from '@/features/master-data/components/LeaveTypesTab'
import { OrgStructureTab } from '@/features/master-data/components/OrgStructureTab'
import { ShiftsTab } from '@/features/master-data/components/ShiftsTab'
import { UserRolesTab } from '@/features/master-data/components/UserRolesTab'
import { MASTER_QUERY_KEYS } from '@/features/master-data/hooks/useMasterData'
import { cn } from '@/lib/utils'

type MasterTabId = 'branches' | 'org' | 'shifts' | 'holidays' | 'leave-types' | 'users'

interface MasterTabConfig {
  id: MasterTabId
  labelKey: Extract<ParseKeys<'masterData'>, `page.tabs.${string}`>
  icon: typeof MapPin
}

const MASTER_TABS: ReadonlyArray<MasterTabConfig> = [
  { id: 'branches', labelKey: 'page.tabs.branches', icon: MapPin },
  { id: 'org', labelKey: 'page.tabs.org', icon: Network },
  { id: 'shifts', labelKey: 'page.tabs.shifts', icon: Clock },
  { id: 'holidays', labelKey: 'page.tabs.holidays', icon: CalendarDays },
  { id: 'leave-types', labelKey: 'page.tabs.leaveTypes', icon: CalendarCheck },
  { id: 'users', labelKey: 'page.tabs.users', icon: Users },
]

function isValidTab(raw: string | null): raw is MasterTabId {
  return MASTER_TABS.some((tab) => tab.id === raw)
}

export function MasterDataPage() {
  const { t } = useTranslation('masterData')
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const fetchingMaster = useIsFetching({ queryKey: MASTER_QUERY_KEYS.all })
  const fetchingUsers = useIsFetching({ queryKey: MASTER_QUERY_KEYS.companyUsers() })
  const isRefreshing = fetchingMaster + fetchingUsers > 0

  const rawTab = searchParams.get('tab')
  const activeTab: MasterTabId = isValidTab(rawTab) ? rawTab : 'branches'

  const handleSelectTab = (tabId: MasterTabId) => {
    setSearchParams({ tab: tabId }, { replace: true })
  }

  const handleRefreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.all })
    void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.companyUsers() })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <Badge variant="secondary">
              <Building2 className="h-3 w-3" aria-hidden="true" />
              {t('page.badge')}
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('page.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('page.description')}</p>
        </div>

        <Button variant="outline" onClick={handleRefreshAll} disabled={isRefreshing}>
          <RefreshCw
            className={cn('h-4 w-4', isRefreshing && 'animate-spin')}
            aria-hidden="true"
          />
          {t('page.refresh')}
        </Button>
      </div>

      {/* semantic tab navigation bar */}
      <div
        role="tablist"
        aria-label={t('page.tabsLabel')}
        className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-muted/50 p-1.5"
      >
        {MASTER_TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`master-tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`master-panel-${tab.id}`}
              onClick={() => handleSelectTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                isActive
                  ? 'border border-border bg-card text-foreground shadow-xs'
                  : 'border border-transparent text-muted-foreground hover:bg-accent/60 hover:text-accent-foreground',
              )}
            >
              <Icon
                className={cn('h-4 w-4', isActive ? 'text-primary' : 'text-muted-foreground')}
                aria-hidden="true"
              />
              <span>{t(tab.labelKey)}</span>
            </button>
          )
        })}
      </div>

      <div
        role="tabpanel"
        id={`master-panel-${activeTab}`}
        aria-labelledby={`master-tab-${activeTab}`}
      >
        {activeTab === 'branches' ? <BranchesTab /> : null}
        {activeTab === 'org' ? <OrgStructureTab /> : null}
        {activeTab === 'shifts' ? <ShiftsTab /> : null}
        {activeTab === 'holidays' ? <HolidaysTab /> : null}
        {activeTab === 'leave-types' ? <LeaveTypesTab /> : null}
        {activeTab === 'users' ? <UserRolesTab /> : null}
      </div>
    </div>
  )
}
