import { useCallback } from 'react'

import { useAuth } from '@/features/auth/hooks/useAuth'
import { isPathAllowedForUser } from '@/features/auth/utils/getPostLoginRedirect'

/**
 * returns the href only when the active role may open its route (same rules as App.tsx),
 * so widgets for e.g. ADMIN render as plain text instead of linking to a 403 page.
 */
export function useDrilldownLink(): (href: string) => string | null {
  const { user } = useAuth()
  return useCallback(
    (href: string) => {
      if (!user) {
        return null
      }
      const pathname = href.split('?')[0]
      return isPathAllowedForUser(user, pathname) ? href : null
    },
    [user],
  )
}
