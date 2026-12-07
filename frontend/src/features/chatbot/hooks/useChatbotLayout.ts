import { useSyncExternalStore } from 'react'
import type { ToasterProps } from 'sonner'

interface ChatbotLayoutState {
  launcherVisible: boolean
  panelOpen: boolean
}

let layoutState: ChatbotLayoutState = { launcherVisible: false, panelOpen: false }
const listeners = new Set<() => void>()

export function setChatbotLayout(next: Partial<ChatbotLayoutState>): void {
  const merged = { ...layoutState, ...next }
  if (
    merged.launcherVisible === layoutState.launcherVisible &&
    merged.panelOpen === layoutState.panelOpen
  ) {
    return
  }
  layoutState = merged
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): ChatbotLayoutState {
  return layoutState
}

// launcher: 48px button at bottom/right 24px (16px below sonner's 600px mobile breakpoint)
const LAUNCHER_SIZE = 48
const DESKTOP_EDGE = 24
const MOBILE_EDGE = 16
const GAP = 12
const PANEL_WIDTH = 380

type ToasterOffsets = Pick<ToasterProps, 'offset' | 'mobileOffset'>

// toasts stack above the launcher, and move left of the open desktop panel so neither is covered
export function useChatbotToasterOffsets(): ToasterOffsets {
  const { launcherVisible, panelOpen } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  if (!launcherVisible) {
    return {}
  }
  return {
    offset: panelOpen
      ? { bottom: DESKTOP_EDGE, right: DESKTOP_EDGE + PANEL_WIDTH + GAP }
      : { bottom: DESKTOP_EDGE + LAUNCHER_SIZE + GAP, right: DESKTOP_EDGE },
    mobileOffset: { bottom: MOBILE_EDGE + LAUNCHER_SIZE + GAP, right: MOBILE_EDGE },
  }
}
