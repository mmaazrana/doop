import { browserChoice } from './browserChoice'

/** How the canvas editor lays out its side panels: islands floating over
 *  the board, or columns docked to the window's edges with the board
 *  between them. */
export type PanelLayout = 'floating' | 'docked'

/* Per browser, like the theme: it is how this device's editor looks. */
export const PANEL_LAYOUT_STORAGE_KEY = 'doop:panel-layout'

export function isPanelLayout(value: unknown): value is PanelLayout {
  return value === 'floating' || value === 'docked'
}

export const {
  get: getPanelLayout,
  set: setPanelLayout,
  useChoice: usePanelLayout,
} = browserChoice(PANEL_LAYOUT_STORAGE_KEY, 'floating', isPanelLayout)
