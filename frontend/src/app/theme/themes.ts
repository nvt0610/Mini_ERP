// Danh sách theme hiện trong ThemeMenu. Mỗi id phải có khối [data-theme='id'] trong styles/themes.css.
export const THEMES = [
  { id: 'indigo', label: 'Chàm', swatch: 'oklch(0.52 0.19 275)' },
  { id: 'blue', label: 'Xanh dương', swatch: 'oklch(0.52 0.17 250)' },
  { id: 'emerald', label: 'Ngọc lục bảo', swatch: 'oklch(0.52 0.13 160)' },
  { id: 'amber', label: 'Hổ phách', swatch: 'oklch(0.52 0.15 60)' },
  { id: 'rose', label: 'Hồng', swatch: 'oklch(0.52 0.19 15)' },
  { id: 'slate', label: 'Xám', swatch: 'oklch(0.52 0.035 255)' },
] as const

export type ThemeId = (typeof THEMES)[number]['id']
export type ColorMode = 'light' | 'dark' | 'system'
export type Density = 'comfortable' | 'compact'

export interface IUiPrefs {
  theme: ThemeId
  mode: ColorMode
  density: Density
}

export const UI_PREFS_KEY = 'erp.ui'
export const DEFAULT_PREFS: IUiPrefs = { theme: 'indigo', mode: 'system', density: 'comfortable' }

export function readPrefs(): IUiPrefs {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY)
    const p = raw ? (JSON.parse(raw) as Partial<IUiPrefs>) : {}
    return {
      theme: THEMES.some((t) => t.id === p.theme) ? (p.theme as ThemeId) : DEFAULT_PREFS.theme,
      mode: p.mode === 'light' || p.mode === 'dark' || p.mode === 'system' ? p.mode : DEFAULT_PREFS.mode,
      density: p.density === 'compact' ? 'compact' : 'comfortable',
    }
  } catch {
    return DEFAULT_PREFS
  }
}

/** Ghi thuộc tính lên <html>. index.html có bản rút gọn chạy trước React để không nháy màu. */
export function applyPrefs(p: IUiPrefs): void {
  const root = document.documentElement
  const dark =
    p.mode === 'dark' || (p.mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  root.dataset.theme = p.theme
  root.dataset.density = p.density
  root.classList.toggle('dark', dark)
}
