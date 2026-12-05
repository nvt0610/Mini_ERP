import { createContext, useContext } from 'react'
import type { IUiPrefs } from './themes'

export interface IThemeContext extends IUiPrefs {
  set: (patch: Partial<IUiPrefs>) => void
}

export const ThemeContext = createContext<IThemeContext | null>(null)

export function useTheme(): IThemeContext {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme phải nằm trong ThemeProvider')
  return ctx
}
