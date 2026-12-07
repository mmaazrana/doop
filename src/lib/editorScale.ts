import { browserChoice } from './browserChoice'

export const editorScales = ['100', '105', '110', '115', '120', '125'] as const
type EditorScale = (typeof editorScales)[number]

export function isEditorScale(value: unknown): value is EditorScale {
  return editorScales.some((scale) => scale === value)
}

export const { set: setEditorScale, useChoice: useEditorScale } = browserChoice(
  'doop:editor-scale',
  '110',
  isEditorScale,
)

/** Convert a pointer's viewport-pixel movement to the control's layout pixels. */
export function controlScale(element: Element): number {
  return Number(getComputedStyle(element).getPropertyValue('--editor-scale')) || 1
}
