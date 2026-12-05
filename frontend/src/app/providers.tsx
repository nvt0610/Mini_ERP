import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, type ReactNode } from 'react'
import { Toaster } from 'sonner'
import { isApiError } from '@/api/errors'
import { handleGlobalError, setForbiddenHandler } from '@/api/global-errors'
import { useAuth } from '@/auth/auth-context'
import { AuthProvider } from '@/auth/AuthProvider'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTheme } from './theme/theme-context'
import { ThemeProvider } from './theme/ThemeProvider'

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleGlobalError }),
  mutationCache: new MutationCache({ onError: handleGlobalError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Lỗi 4xx không thử lại (sai quyền / không tồn tại); lỗi mạng/5xx thử 1 lần.
      retry: (count, e) => !(isApiError(e) && e.status >= 400 && e.status < 500) && count < 1,
      refetchOnWindowFocus: false,
    },
  },
})

function ForbiddenBridge() {
  const { reloadMe } = useAuth()
  useEffect(() => setForbiddenHandler(() => void reloadMe().catch(() => undefined)), [reloadMe])
  return null
}

function ThemedToaster() {
  const { mode } = useTheme()
  // Dưới phải: không che nút thao tác ở PageHeader (góc trên phải).
  return <Toaster richColors closeButton position="bottom-right" theme={mode} />
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ForbiddenBridge />
          <TooltipProvider>{children}</TooltipProvider>
          <ThemedToaster />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
