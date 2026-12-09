import type {
  DashboardSummary,
  ExportAttendanceParams,
  ExportPayrollParams,
  SidebarCounts,
} from '@/features/dashboard/types/dashboard.types'
import { ApiRequestError, apiClient, apiGet, unwrapApiData } from '@/lib/api'

export async function getDashboardSummary(days = 30): Promise<DashboardSummary> {
  const res = await apiGet<DashboardSummary>('/dashboard/summary', {
    params: { days },
  })
  return unwrapApiData(res.data, 'Failed to load dashboard analytics')
}

export async function getSidebarCounts(): Promise<SidebarCounts> {
  const res = await apiGet<SidebarCounts>('/dashboard/sidebar-counts')
  return unwrapApiData(res.data, 'Failed to load sidebar counts')
}

function parseFilenameFromDisposition(
  disposition: string | undefined,
  fallbackFilename: string,
): string {
  if (!disposition) {
    return fallbackFilename
  }
  const utf8Match = /filename\*=UTF-8''([^;\n]+)/i.exec(disposition)
  if (utf8Match?.[1]) {
    return decodeURIComponent(utf8Match[1].trim())
  }
  const quotedMatch = /filename="([^"]+)"/i.exec(disposition)
  if (quotedMatch?.[1]) {
    return quotedMatch[1].trim()
  }
  const plainMatch = /filename=([^;\n]+)/i.exec(disposition)
  if (plainMatch?.[1]) {
    return plainMatch[1].trim()
  }
  return fallbackFilename
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => {
    window.URL.revokeObjectURL(objectUrl)
  }, 1000)
}

async function rethrowBlobApiError(err: unknown): Promise<never> {
  if (err instanceof ApiRequestError && err.error instanceof Blob) {
    try {
      const rawText = await err.error.text()
      const parsed = JSON.parse(rawText) as { message?: string; error?: unknown }
      if (typeof parsed.message === 'string' && parsed.message.trim() !== '') {
        throw new ApiRequestError(parsed.message, {
          status: err.status,
          error: parsed.error ?? err.error,
        })
      }
    } catch (innerErr) {
      if (innerErr instanceof ApiRequestError) {
        throw innerErr
      }
    }
  }
  throw err
}

export async function exportAttendanceReport(params: ExportAttendanceParams): Promise<void> {
  const fallbackName = `attendance_report_${params.year}_${String(params.month).padStart(2, '0')}.${params.format}`
  try {
    const response = await apiClient.get<Blob>('/reports/attendance/export', {
      params: {
        month: params.month,
        year: params.year,
        format: params.format,
      },
      responseType: 'blob',
    })
    const disposition = response.headers['content-disposition'] as string | undefined
    const filename = parseFilenameFromDisposition(disposition, fallbackName)
    triggerBlobDownload(response.data, filename)
  } catch (err) {
    await rethrowBlobApiError(err)
  }
}

export async function exportPayrollReport(params: ExportPayrollParams): Promise<void> {
  const fallbackName = `payroll_report_${params.periodId}.xlsx`
  try {
    const response = await apiClient.get<Blob>('/reports/payroll/export', {
      params: {
        period_id: params.periodId,
        format: 'xlsx',
      },
      responseType: 'blob',
    })
    const disposition = response.headers['content-disposition'] as string | undefined
    const filename = parseFilenameFromDisposition(disposition, fallbackName)
    triggerBlobDownload(response.data, filename)
  } catch (err) {
    await rethrowBlobApiError(err)
  }
}
