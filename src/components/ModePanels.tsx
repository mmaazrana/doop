import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import type { ClientCanvas as Canvas, Frame } from '../../shared/types'
import { canvasPages, pageFrames } from '../../shared/pages'
import { flowStartFrame, prototypeLinks, targetsFrame, type PrototypeLink } from '../../shared/prototype'
import { useStore } from '../lib/store'
import { setFlowStart } from '../lib/prototype'
import { PROTO_SCALINGS, readProtoScaling, saveProtoScaling, type ProtoScaling } from '../lib/prototypePlayer'
import { cn } from '../lib/utils'
import { useT, type PlainMessageKey } from '../lib/i18n'
import {
  Panel,
  PanelBody,
  PanelClose,
  PanelHeader,
  PanelTabsRoot,
  PanelTab,
  PanelTabs,
  type PanelSurface,
} from './ui/panel'
import { PropertyRow, PropertySection, SelectField } from './ui/property-field'
import { Button } from './ui/button'
import { Switch } from './ui/switch'
import { CommentIcon, PlayIcon, PrototypeModeIcon } from './ui/icons'
import { CommentsPanel } from './CommentsPanel'

const SCALING_LABEL: Record<ProtoScaling, PlainMessageKey> = {
  actual: 'panels.protoScaleActual',
  responsive: 'panels.protoScaleResponsive',
  'fit-width': 'panels.protoScaleFitWidth',
  fit: 'panels.protoScaleFit',
  fill: 'panels.protoScaleFill',
}

function leaveMode() {
  const s = useStore.getState()
  s.setPrototypeMode(false)
}

export function InspectorModeTabs({ prototype = false }: { prototype?: boolean }) {
  const t = useT()
  return (
    <PanelTabsRoot
      className="flex-none items-start border-b border-line-soft px-2 py-1.5"
      value={prototype ? 'prototype' : 'design'}
      onValueChange={(tab) => {
        const s = useStore.getState()
        if (tab === 'design' && prototype) {
          if (s.selectedId) s.setInspectorOpen(true)
          else s.setPagePanelOpen(true)
        }
        s.setPrototypeMode(tab === 'prototype')
      }}
    >
      <PanelTabs aria-label={t('stage.canvasMode')}>
        <PanelTab value="design">{t('inspector.tabDesign')}</PanelTab>
        <PanelTab value="prototype">{t('inspector.tabPrototype')}</PanelTab>
      </PanelTabs>
    </PanelTabsRoot>
  )
}

function ModePanel({
  title,
  icon,
  prototype = false,
  surface,
  style,
  children,
}: {
  title: string
  icon: ReactNode
  prototype?: boolean
  surface: PanelSurface
  style?: CSSProperties
  children: ReactNode
}) {
  const t = useT()
  return (
    <Panel
      surface={surface}
      className={cn(
        'w-[244px]',
        surface === 'floating' ? 'top-2.5 max-h-[calc(100%-24px)] transition-[right] duration-150' : 'border-l',
      )}
      style={style}
    >
      {prototype && <InspectorModeTabs prototype />}
      <PanelHeader className="pl-2.5">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-label text-ink">
          <span className="flex-none text-ink-faint [&_svg]:size-3.5">{icon}</span>
          <span className="truncate">{title}</span>
        </span>
        <PanelClose label={t('modePanels.backToEdit')} onClick={leaveMode} />
      </PanelHeader>
      {children}
    </Panel>
  )
}

export function PrototypeModePanel({
  frame,
  surface = 'floating',
  style,
  onPlay,
}: {
  frame: Frame | null
  surface?: PanelSurface
  style?: CSSProperties
  onPlay: (frameId: string) => void
}) {
  const t = useT()
  const canvas = useStore((s) => s.canvas)
  const activePageId = useStore((s) => s.activePageId)
  if (!canvas) return null
  const page = canvasPages(canvas).find((p) => p.id === activePageId) ?? canvasPages(canvas)[0]!
  return (
    <ModePanel prototype title={t('modePanels.prototype')} icon={<PrototypeModeIcon />} surface={surface} style={style}>
      <PanelBody>
        {frame ? (
          <FrameFlow canvas={canvas} pageId={page.id} frame={frame} onPlay={onPlay} />
        ) : (
          <p className="border-b border-line-soft px-3 py-2.5 text-caption text-ink-faint">
            {t('modePanels.protoHint')}
          </p>
        )}
        <PageFlow onPlay={onPlay} />
      </PanelBody>
    </ModePanel>
  )
}

function useLinks(canvas: Canvas, pageId: string): PrototypeLink[] {
  const frames = useMemo(() => pageFrames(canvas, pageId), [canvas, pageId])
  return useMemo(() => prototypeLinks({ frames }), [frames])
}

function FrameFlow({
  canvas,
  pageId,
  frame,
  onPlay,
}: {
  canvas: Canvas
  pageId: string
  frame: Frame
  onPlay: (frameId: string) => void
}) {
  const t = useT()
  const links = useLinks(canvas, pageId)
  const page = canvasPages(canvas).find((p) => p.id === pageId)
  const out = links.filter((link) => link.fromFrameId === frame.id)
  const into = links.filter(
    (link) => link.fromFrameId !== frame.id && targetsFrame(link.interaction) && link.interaction.target === frame.id,
  )
  const nameOf = (id: string) => canvas.frames.find((f) => f.id === id)?.name ?? id
  return (
    <>
      <PropertySection title={frame.name}>
        <label className="flex min-h-7 cursor-pointer items-center justify-between gap-2 text-label text-ink">
          {t('modePanels.flowStart')}
          <Switch
            size="sm"
            aria-label={t('inspector.startFlowHere')}
            checked={page?.startFrameId === frame.id}
            onCheckedChange={(on) => setFlowStart(canvas.id, pageId, on ? frame.id : null)}
          />
        </label>
        <Button variant="solid" size="sm" className="mt-1 w-full gap-1.5" onClick={() => onPlay(frame.id)}>
          <PlayIcon className="size-3.5 fill-none" strokeWidth={1.8} />
          {t('modePanels.playFromFrame')}
        </Button>
      </PropertySection>
      <LinkList
        title={t('modePanels.linksOut', { count: out.length })}
        empty={t('modePanels.noLinksOut')}
        rows={out.map((link) => ({
          key: `${link.element}:${link.interaction.target ?? link.interaction.action}`,
          label: link.element,
          detail: targetsFrame(link.interaction) ? nameOf(link.interaction.target) : link.interaction.action,
          frameId: targetsFrame(link.interaction) ? link.interaction.target : null,
        }))}
      />
      <LinkList
        title={t('modePanels.linksIn', { count: into.length })}
        empty={t('modePanels.noLinksIn')}
        rows={into.map((link) => ({
          key: `${link.fromFrameId}:${link.element}`,
          label: nameOf(link.fromFrameId),
          detail: link.element,
          frameId: link.fromFrameId,
        }))}
      />
    </>
  )
}

function LinkList({
  title,
  empty,
  rows,
}: {
  title: string
  empty: string
  rows: { key: string; label: string; detail: string; frameId: string | null }[]
}) {
  return (
    <PropertySection title={title}>
      {rows.length === 0 ? (
        <p className="text-caption text-ink-faint">{empty}</p>
      ) : (
        <ul className="-mx-1 flex flex-col">
          {rows.map((row) => (
            <li key={row.key}>
              <Button
                variant="bare"
                className="h-7 w-full justify-start gap-1.5 rounded-row px-1 text-body font-normal text-ink"
                disabled={!row.frameId}
                onClick={() => row.frameId && useStore.getState().select(row.frameId)}
              >
                <span className="truncate">{row.label}</span>
                <span className="ml-auto truncate text-caption text-ink-faint">{row.detail}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </PropertySection>
  )
}

export function PageFlow({ onPlay }: { onPlay: (frameId: string) => void }) {
  const canvas = useStore((s) => s.canvas)
  const activePageId = useStore((s) => s.activePageId)
  if (!canvas) return null
  const pages = canvasPages(canvas)
  const page = pages.find((p) => p.id === activePageId) ?? pages[0]!
  return <PageFlowSettings canvas={canvas} pageId={page.id} pageName={page.name} onPlay={onPlay} />
}

function PageFlowSettings({
  canvas,
  pageId,
  pageName,
  onPlay,
}: {
  canvas: Canvas
  pageId: string
  pageName: string
  onPlay: (frameId: string) => void
}) {
  const t = useT()
  const [scaling, setScaling] = useState(readProtoScaling)
  const links = useLinks(canvas, pageId)
  const frames = pageFrames(canvas, pageId)
  const start = flowStartFrame(canvas, pageId)
  const page = canvasPages(canvas).find((p) => p.id === pageId)
  const NONE = '__none__'
  return (
    <PropertySection title={t('modePanels.pageFlow', { page: pageName })}>
      <PropertyRow label={t('inspector.flowStartRow')}>
        <SelectField
          label={t('modePanels.startFrame')}
          value={page?.startFrameId ?? NONE}
          options={[
            { value: NONE, label: t('modePanels.firstFrame') },
            ...frames.map((f) => ({ value: f.id, label: f.name })),
          ]}
          onChange={(v) => setFlowStart(canvas.id, pageId, v === NONE ? null : v)}
        />
      </PropertyRow>
      <PropertyRow label={t('modePanels.scaling')}>
        <SelectField
          label={t('modePanels.scaling')}
          value={scaling}
          options={PROTO_SCALINGS.map((value) => ({ value, label: t(SCALING_LABEL[value]) }))}
          onChange={(v) => {
            setScaling(v)
            saveProtoScaling(v)
          }}
        />
      </PropertyRow>
      <p className="my-2.5 text-caption text-ink-faint">{t('modePanels.linkCount', { count: links.length })}</p>
      <Button
        variant="primary"
        size="sm"
        className="mt-1 w-full gap-1.5"
        disabled={!start}
        onClick={() => start && onPlay(start.id)}
      >
        <PlayIcon className="size-3.5 fill-none" strokeWidth={1.8} />
        {t('modePanels.play')}
      </Button>
    </PropertySection>
  )
}

export function CommentModePanel({ surface = 'floating', style }: { surface?: PanelSurface; style?: CSSProperties }) {
  const t = useT()
  const resolving = useStore((s) => s.tool === 'resolve')
  return (
    <ModePanel title={t('modePanels.comments')} icon={<CommentIcon />} surface={surface} style={style}>
      <p className="border-b border-line-soft px-3 py-2 text-caption text-ink-faint">
        {t(resolving ? 'stage.quickResolveHint' : 'modePanels.commentHint')}
      </p>
      <div className="flex min-h-0 flex-1 flex-col">
        <CommentsPanel />
      </div>
    </ModePanel>
  )
}
