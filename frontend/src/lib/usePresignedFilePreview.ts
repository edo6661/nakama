import { useCallback, useRef, useState } from 'react'

export interface UsePresignedFilePreviewOptions<TTarget> {
  fetchUrl: (target: TTarget) => Promise<string>
  formatError: (err: unknown, target: TTarget) => string
}

interface PresignedPreviewState<TTarget> {
  target: TTarget
  url: string | null
  isLoading: boolean
  errorMessage: string | null
}

// manages on-click presigned url fetches for FilePreviewDialog without caching urls across opens
export function usePresignedFilePreview<TTarget>({
  fetchUrl,
  formatError,
}: UsePresignedFilePreviewOptions<TTarget>) {
  const [state, setState] = useState<PresignedPreviewState<TTarget> | null>(null)
  const requestSeqRef = useRef(0)

  const openPreview = useCallback(
    async (target: TTarget) => {
      const seq = ++requestSeqRef.current
      setState({
        target,
        url: null,
        isLoading: true,
        errorMessage: null,
      })
      try {
        const nextUrl = await fetchUrl(target)
        if (requestSeqRef.current !== seq) {
          return
        }
        setState((prev) =>
          prev ? { ...prev, url: nextUrl, isLoading: false, errorMessage: null } : null,
        )
      } catch (err) {
        if (requestSeqRef.current !== seq) {
          return
        }
        setState((prev) =>
          prev
            ? {
                ...prev,
                url: null,
                isLoading: false,
                errorMessage: formatError(err, target),
              }
            : null,
        )
      }
    },
    [fetchUrl, formatError],
  )

  const openWithUrl = useCallback((target: TTarget, url: string) => {
    requestSeqRef.current += 1
    setState({
      target,
      url,
      isLoading: false,
      errorMessage: null,
    })
  }, [])

  const closePreview = useCallback(() => {
    requestSeqRef.current += 1
    setState(null)
  }, [])

  const onOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        closePreview()
      }
    },
    [closePreview],
  )

  const retry = useCallback(() => {
    if (!state) {
      return
    }
    void openPreview(state.target)
  }, [openPreview, state])

  return {
    open: state !== null,
    target: state?.target ?? null,
    url: state?.url ?? null,
    isLoading: state?.isLoading ?? false,
    errorMessage: state?.errorMessage ?? null,
    openPreview,
    openWithUrl,
    retry,
    onOpenChange,
  }
}
