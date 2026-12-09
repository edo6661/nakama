import { KeyRound, Laptop, Package, Smartphone } from 'lucide-react'

import type { BadgeProps } from '@/components/ui/badge'
import type { AssetCategory, AssetStatus } from '@/features/assets/types/assets.types'

export const ASSET_CATEGORIES: ReadonlyArray<AssetCategory> = [
  'LAPTOP',
  'PHONE',
  'ACCESS_CARD',
  'OTHER',
]

export const ASSET_STATUSES: ReadonlyArray<AssetStatus> = [
  'AVAILABLE',
  'ASSIGNED',
  'MAINTENANCE',
  'RETIRED',
]

export function getAssetStatusVariant(status: AssetStatus): NonNullable<BadgeProps['variant']> {
  switch (status) {
    case 'AVAILABLE':
      return 'success'
    case 'ASSIGNED':
      return 'default'
    case 'MAINTENANCE':
      return 'warning'
    case 'RETIRED':
      return 'secondary'
  }
}

export function getAssetCategoryIcon(category: AssetCategory) {
  switch (category) {
    case 'LAPTOP':
      return Laptop
    case 'PHONE':
      return Smartphone
    case 'ACCESS_CARD':
      return KeyRound
    case 'OTHER':
      return Package
  }
}
