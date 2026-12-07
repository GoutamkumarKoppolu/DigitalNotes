import {
  CaptureUpdateAction,
  DefaultSidebar,
  Excalidraw,
  hashElementsVersion,
  MainMenu,
  restoreElements,
  Sidebar,
  WelcomeScreen,
} from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type {
  ExcalidrawImperativeAPI,
  LibraryItems,
} from '@excalidraw/excalidraw/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/store'
import * as I from '../../app/ui/icons'
import { APP_NAME } from '../../config'
import { db } from '../../storage/db'
import { savePage } from '../../storage/repo'
import {
  addSkeletons,
  assetToFile,
  focusElement,
  sceneOf,
  setCanvasApi,
  toCanvasData,
  type Scene,
} from './api'
import { pageLinksOf, parsePageLink } from './links'
import { TEMPLATES } from './templates'
import { BUILTIN_PREFIX } from './shapes'
import { ShapesPanel } from './ShapesPanel'

/** The sidebar tab with the built-in shapes, named and grouped (ShapesPanel). */
export const SHAPES_TAB = 'shapes'

const SAVE_DEBOUNCE_MS = 400 // ≤ 1 s (F-PR-05)

/** Changes only when content changes, not on zoom/scroll (spec §8). */
const signature = ({ elements, appState: s }: Scene) =>
  `${hashElementsVersion(elements)}|${s.viewBackgroundColor}|${s.gridModeEnabled}`

interface Props {
  pageId: string
  title: string
  readOnly: boolean
  presenting?: boolean
  onFiles: (files: File[]) => void
  onTemplates?: () => void
  onHelp?: () => void
  onLibraries?: () => void
}

export default function Canvas({
  pageId,
  title,
  readOnly,
  presenting = false,
  onFiles,
  onTemplates,
  onHelp,
  onLibraries,
}: Props) {
  const imageInput = useRef<HTMLInputElement>(null)
  const theme = useApp((s) => s.theme)
  const setSaveState = useApp((s) => s.setSaveState)
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const savedSig = useRef<string | null>(null)
  // The latest scene from onChange. Saving reads this, not the API: when the page is switched,
  // Excalidraw has already torn its scene down by the time our cleanup runs.
  const latest = useRef<Scene | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const scene = latest.current
    if (!scene || savedSig.current === null || readOnly) return
    const sig = signature(scene)
    if (sig === savedSig.current) return
    const before = savedSig.current
    savedSig.current = sig
    setSaveState('saving')
    try {
      await savePage(pageId, {
        canvas: toCanvasData(scene),
        links: pageLinksOf(scene.elements),
      })
      setSaveState('saved')
    } catch {
      // NF-05 (e.g. QuotaExceededError): the scene stays on screen and the next change retries.
      savedSig.current = before
      setSaveState('failed')
    }
  }, [pageId, readOnly, setSaveState])

  // Load the page into the scene once the canvas is ready.
  useEffect(() => {
    if (!api) return
    let cancelled = false
    setCanvasApi(api)
    void (async () => {
      const page = await db.pages.get(pageId)
      if (!page || cancelled) return
      const assets = await db.assets.bulkGet(Object.keys(page.canvas.files))
      api.addFiles(assets.flatMap((a) => (a ? [assetToFile(a)] : [])))
      const { viewBackgroundColor, gridSize } = page.canvas.appState
      api.updateScene({
        // library boundary: our validated elements are Excalidraw elements
        elements: restoreElements(page.canvas.elements as never, null),
        appState: {
          viewBackgroundColor: viewBackgroundColor ?? '#ffffff',
          gridModeEnabled: gridSize != null,
          gridSize: gridSize ?? api.getAppState().gridSize,
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      })
      api.history.clear()
      if (page.canvas.elements.length)
        api.scrollToContent(undefined, {
          fitToViewport: true,
          viewportZoomFactor: 0.9,
        })
      latest.current = sceneOf(api)
      savedSig.current = signature(latest.current)
      const saved =
        ((await db.settings.get('library'))?.value as
          LibraryItems | undefined) ?? []
      if (!cancelled)
        await api.updateLibrary({
          // Built-in shapes live in the Shapes tab, with names; the Library tab keeps the
          // user's own items and the community libraries they added.
          libraryItems: saved,
          merge: false,
        })
      if (cancelled) return
      // A new page from a template, or a search result to show (F-WS-07, F-WS-06).
      const pending = useApp.getState().takePendingCanvas(pageId)
      const template = TEMPLATES.find((t) => t.id === pending?.templateId)
      if (template) {
        addSkeletons(api, template.build())
        api.scrollToContent(undefined, {
          fitToViewport: true,
          viewportZoomFactor: 0.9,
        })
      }
      if (pending?.elementId) focusElement(api, pending.elementId)
    })()
    return () => {
      cancelled = true
      setCanvasApi(null)
    }
  }, [api, pageId])

  // Save on the way out (page switch, tab close).
  useEffect(() => {
    // Firefox may refuse IndexedDB writes during unload; the debounced save has already run.
    const onHide = () => void flush().catch(() => undefined)
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      void flush()
    }
  }, [flush])

  // The Library panel's "Browse libraries" opens our bundled community libraries instead of
  // libraries.excalidraw.com, whose "add" step downloads from a host the app may not contact.
  // shortcut: relies on Excalidraw 0.18's class name; the community-libraries E2E test fails if
  // an upgrade renames it.
  useEffect(() => {
    if (!onLibraries) return
    const onClick = (e: MouseEvent) => {
      if (
        !(e.target instanceof Element) ||
        !e.target.closest('.library-menu-browse-button')
      )
        return
      e.preventDefault()
      e.stopPropagation()
      onLibraries()
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [onLibraries])

  // Pasted images go through our pipeline, never Excalidraw's (keeps EXIF out of memory and exports).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (!files.length) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!readOnly) onFiles(files)
    }
    window.addEventListener('paste', onPaste, true)
    return () => window.removeEventListener('paste', onPaste, true)
  }, [onFiles, readOnly])

  return (
    <div
      className="canvas"
      onDragOverCapture={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDropCapture={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        e.stopPropagation()
        if (!readOnly) onFiles([...e.dataTransfer.files])
      }}
    >
      <Excalidraw
        excalidrawAPI={setApi}
        theme={theme}
        name={title}
        viewModeEnabled={readOnly || presenting}
        zenModeEnabled={presenting}
        aiEnabled={false}
        validateEmbeddable={() => false}
        onLinkOpen={(element, event) => {
          const target = parsePageLink(element.link)
          if (!target) return // ordinary web links open as usual
          event.preventDefault()
          const app = useApp.getState()
          if (app.pages.some((p) => p.id === target)) app.openPage(target)
          else
            app.notify(
              'That page was deleted or belongs to another workspace.',
              'error',
            )
        }}
        onChange={(elements, appState, files) => {
          if (savedSig.current === null || readOnly) return
          latest.current = { elements, appState, files }
          clearTimeout(timer.current)
          timer.current = setTimeout(() => void flush(), SAVE_DEBOUNCE_MS)
        }}
        onLibraryChange={(items) =>
          db.settings.put({
            key: 'library',
            value: items.filter((i) => !i.id.startsWith(BUILTIN_PREFIX)),
          })
        }
        UIOptions={{
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            export: false,
            toggleTheme: false,
            saveAsImage: true,
          },
          tools: { image: false },
        }}
      >
        <DefaultSidebar>
          <DefaultSidebar.TabTriggers>
            <Sidebar.TabTrigger tab={SHAPES_TAB} title="Shapes">
              <I.Diagram />
            </Sidebar.TabTrigger>
          </DefaultSidebar.TabTriggers>
          <Sidebar.Tab tab={SHAPES_TAB} className="shapes-tab">
            {api && <ShapesPanel api={api} />}
          </Sidebar.Tab>
        </DefaultSidebar>
        <MainMenu>
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.DefaultItems.Help />
        </MainMenu>
        {/* Shown only while the board is empty: plain starting points, no learning needed. */}
        <WelcomeScreen>
          <WelcomeScreen.Hints.ToolbarHint>
            Pick a shape or pen here, then drag on the board
          </WelcomeScreen.Hints.ToolbarHint>
          <WelcomeScreen.Hints.MenuHint>
            Board options: background, clear, export
          </WelcomeScreen.Hints.MenuHint>
          <WelcomeScreen.Hints.HelpHint />
          <WelcomeScreen.Center>
            <WelcomeScreen.Center.Logo>{APP_NAME}</WelcomeScreen.Center.Logo>
            <WelcomeScreen.Center.Heading>
              This page is empty. Start drawing, or pick one of these:
            </WelcomeScreen.Center.Heading>
            <WelcomeScreen.Center.Menu>
              {onTemplates && (
                <WelcomeScreen.Center.MenuItem
                  onSelect={onTemplates}
                  icon={<I.Template />}
                >
                  Start from a template
                </WelcomeScreen.Center.MenuItem>
              )}
              <WelcomeScreen.Center.MenuItem
                onSelect={() =>
                  api?.toggleSidebar({ name: 'default', tab: SHAPES_TAB })
                }
                icon={<I.Library />}
              >
                Flowchart & system-design shapes
              </WelcomeScreen.Center.MenuItem>
              <WelcomeScreen.Center.MenuItem
                onSelect={() => imageInput.current?.click()}
                icon={<I.ImageIcon />}
              >
                Insert an image (or paste one)
              </WelcomeScreen.Center.MenuItem>
              {onHelp && (
                <WelcomeScreen.Center.MenuItem
                  onSelect={onHelp}
                  icon={<I.Help />}
                  shortcut="?"
                >
                  How everything works
                </WelcomeScreen.Center.MenuItem>
              )}
            </WelcomeScreen.Center.Menu>
          </WelcomeScreen.Center>
        </WelcomeScreen>
      </Excalidraw>
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Choose images to insert"
        onChange={(e) => {
          if (!readOnly) onFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    </div>
  )
}
