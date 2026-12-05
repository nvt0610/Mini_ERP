import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ThemeContext } from './theme-context'
import { applyPrefs, readPrefs, UI_PREFS_KEY, type IUiPrefs } from './themes'

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<IUiPrefs>(readPrefs)

  useEffect(() => {
    applyPrefs(prefs)
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs))
    if (prefs.mode !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyPrefs(prefs)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [prefs])

  const set = useCallback((patch: Partial<IUiPrefs>) => setPrefs((p) => ({ ...p, ...patch })), [])
  const value = useMemo(() => ({ ...prefs, set }), [prefs, set])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
