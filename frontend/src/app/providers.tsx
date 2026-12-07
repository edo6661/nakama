import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { BrowserRouter } from 'react-router-dom'

import { ThemeProvider } from '@/components/layout/ThemeProvider'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider } from '@/features/auth/hooks/useAuth'
import { ChatbotWidget } from '@/features/chatbot/components/ChatbotWidget'
import { useChatbotToasterOffsets } from '@/features/chatbot/hooks/useChatbotLayout'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
})

// toasts stack above the chat launcher and shift left of the open chat panel
function AppToaster() {
  const offsets = useChatbotToasterOffsets()
  return <Toaster position="bottom-right" {...offsets} />
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="system">
        <BrowserRouter>
          <AuthProvider>
            <TooltipProvider delayDuration={200}>
              {children}
              <ChatbotWidget />
            </TooltipProvider>
            <AppToaster />
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
