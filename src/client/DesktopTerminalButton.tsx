import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { NS } from './locales.ts'

export interface DesktopTerminalSession {
  readonly terminalId: string
  readonly pid: number
}

export interface DesktopTerminalRead {
  readonly data: string
  readonly cursor: number
  readonly reset: boolean
  readonly exited: boolean
  readonly exitCode: number | null
  readonly signal: number | null
}

/** Structural client contract published by our DSH Desktop fork. */
export interface DesktopTerminalService {
  openSessionTerminal(sessionId: string, cols: number, rows: number): Promise<DesktopTerminalSession>
  readSessionTerminal(terminalId: string, cursor: number, signal?: AbortSignal): Promise<DesktopTerminalRead>
  writeSessionTerminal(terminalId: string, data: string): Promise<void>
  resizeSessionTerminal(terminalId: string, cols: number, rows: number): Promise<void>
  closeSessionTerminal(terminalId: string): Promise<void>
}

type DesktopTerminalButtonProps = Pick<
  PropsRuntime<'conversation.session.header.utilities'>,
  'sessionId'
> & PropsLocale<typeof NS> & {
  terminal: DesktopTerminalService
}

const stylesheet = `
.dcu-session-terminal{display:flex;align-items:center;-webkit-app-region:no-drag}
.dcu-session-terminal-button{display:grid;width:32px;height:32px;place-items:center;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background-color .16s ease,color .16s ease}
.dcu-session-terminal-button:hover,.dcu-session-terminal-button[data-open=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dcu-session-terminal-button:focus-visible{outline:2px solid var(--dsw-alias-button-info-fill);outline-offset:1px}
.dcu-terminal-docked{box-sizing:border-box!important;padding-bottom:var(--dcu-terminal-dock-height)!important}
.dcu-terminal-panel{position:fixed;z-index:10010;display:flex;min-width:0;min-height:220px;max-height:calc(100vh - 140px);overflow:hidden;flex-direction:column;border-top:1px solid var(--dsw-alias-border-l2);background:#111413;box-shadow:0 -10px 28px rgba(0,0,0,.12);color:#d6dad8;-webkit-app-region:no-drag}
.dcu-terminal-resize-handle{position:absolute;z-index:2;top:0;right:0;left:0;height:7px;cursor:ns-resize;touch-action:none}.dcu-terminal-resize-handle:after{position:absolute;top:0;right:0;left:0;height:1px;background:transparent;content:""}.dcu-terminal-resize-handle:hover:after{background:var(--dsw-alias-state-business-primary)}
.dcu-terminal-header{display:flex;flex:none;align-items:center;gap:8px;height:36px;padding:0 8px 0 12px;border-bottom:1px solid rgba(255,255,255,.09);background:#191d1b;font:12px/18px var(--dsw-font-family)}
.dcu-terminal-title{overflow:hidden;min-width:0;color:#d6dad8;font-weight:600;text-overflow:ellipsis;white-space:nowrap}.dcu-terminal-meta{color:#7f8985}.dcu-terminal-spacer{flex:1}.dcu-terminal-state{overflow:hidden;max-width:220px;color:#9aa39f;text-overflow:ellipsis;white-space:nowrap}.dcu-terminal-state[data-error=true]{color:#ff8585}
.dcu-terminal-control{display:grid;width:26px;height:26px;place-items:center;border:0;border-radius:6px;background:transparent;color:#9aa39f;cursor:pointer}.dcu-terminal-control:hover{background:rgba(255,255,255,.08);color:#f3f5f4}.dcu-terminal-control:disabled{cursor:default;opacity:.45}
.dcu-terminal-host{position:relative;min-height:0;flex:1;padding:8px 8px 6px;background:#111413}.dcu-terminal-host>.xterm{height:100%}
.dcu-terminal-host .xterm{position:relative;cursor:text;user-select:none;-webkit-user-select:none}.dcu-terminal-host .xterm.focus,.dcu-terminal-host .xterm:focus{outline:none}.dcu-terminal-host .xterm-helpers{position:absolute;z-index:5;top:0}.dcu-terminal-host .xterm-helper-textarea{position:absolute;z-index:-5;top:0;left:-9999em;width:0;height:0;margin:0;padding:0;overflow:hidden;border:0;opacity:0;resize:none;white-space:nowrap}.dcu-terminal-host .composition-view{position:absolute;z-index:1;display:none;background:#000;color:#fff;white-space:nowrap}.dcu-terminal-host .composition-view.active{display:block}.dcu-terminal-host .xterm-viewport{position:absolute;inset:0;overflow-y:scroll;background:#111413;cursor:default}.dcu-terminal-host .xterm-screen{position:relative}.dcu-terminal-host .xterm-screen canvas{position:absolute;top:0;left:0}.dcu-terminal-host .xterm-char-measure-element{position:absolute;top:0;left:-9999em;display:inline-block;visibility:hidden;line-height:normal}.dcu-terminal-host .xterm-accessibility:not(.debug),.dcu-terminal-host .xterm-message{position:absolute;z-index:10;inset:0;color:transparent;pointer-events:none}.dcu-terminal-host .xterm-accessibility-tree{font-family:monospace;white-space:pre;user-select:text}.dcu-terminal-host .xterm-accessibility-tree>div{width:fit-content;transform-origin:left}.dcu-terminal-host .live-region{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
@media (max-width:720px){.dcu-terminal-panel{min-height:180px}}
@media (prefers-reduced-motion:reduce){.dcu-session-terminal-button{transition:none}}
`

function TerminalIcon() {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="2.25" y="3.25" width="13.5" height="11.5" rx="2" stroke="currentColor" strokeWidth="1.5" /><path d="m5.25 7 2 2-2 2M9.25 11h3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

function StopIcon() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="3" y="3" width="8" height="8" rx="1" fill="currentColor" /></svg>
}

function CloseIcon() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="m3 3 8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
}

function boundedGrid(terminal: Terminal): { cols: number; rows: number } {
  return {
    cols: Math.max(20, Math.min(500, terminal.cols)),
    rows: Math.max(4, Math.min(200, terminal.rows)),
  }
}

type PanelState = 'starting' | 'running' | 'exited' | 'failed'

function DesktopTerminalPanel({ sessionId, terminal: service, t, onHide, conversationRoot }: DesktopTerminalButtonProps & { onHide: () => void; conversationRoot: HTMLElement }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const terminalIdRef = useRef<string>()
  const [panelState, setPanelState] = useState<PanelState>('starting')
  const [pid, setPid] = useState<number>()
  const [error, setError] = useState(false)
  const [height, setHeight] = useState(() => Math.round(Math.min(430, Math.max(260, window.innerHeight * 0.38))))
  const [bounds, setBounds] = useState(() => ({ left: 0, width: window.innerWidth, bottom: 0 }))

  useEffect(() => {
    const update = (): void => {
      const rect = conversationRoot.getBoundingClientRect()
      setBounds({
        left: Math.round(rect.left),
        width: Math.round(rect.width),
        bottom: Math.max(0, Math.round(window.innerHeight - rect.bottom)),
      })
    }
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    observer?.observe(conversationRoot)
    window.addEventListener('resize', update)
    update()
    return () => { observer?.disconnect(); window.removeEventListener('resize', update) }
  }, [conversationRoot])

  useEffect(() => {
    conversationRoot.classList.add('dcu-terminal-docked')
    conversationRoot.style.setProperty('--dcu-terminal-dock-height', `${height}px`)
    return () => {
      conversationRoot.classList.remove('dcu-terminal-docked')
      conversationRoot.style.removeProperty('--dcu-terminal-dock-height')
    }
  }, [conversationRoot, height])

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const abort = new AbortController()
    const xterm = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontFamily: '"SFMono-Regular",Consolas,"Liberation Mono",Menlo,monospace',
      fontSize: 13,
      lineHeight: 1.22,
      scrollback: 8_000,
      theme: {
        background: '#111413', foreground: '#d6dad8', cursor: '#b8c4bf', selectionBackground: '#355f50',
        black: '#111413', red: '#ff7676', green: '#7fd694', yellow: '#e1c46b', blue: '#78a9ff',
        magenta: '#d7a0ff', cyan: '#76d7d0', white: '#d6dad8', brightBlack: '#6d7773', brightWhite: '#ffffff',
      },
    })
    const fit = new FitAddon()
    xterm.loadAddon(fit)
    xterm.open(host)
    fit.fit()
    let active = true
    let cursor = 0
    let writeQueue = Promise.resolve()

    const fail = (): void => {
      if (!active) return
      setPanelState('failed')
      setError(true)
    }
    const input = xterm.onData(data => {
      const terminalId = terminalIdRef.current
      if (terminalId === undefined) return
      writeQueue = writeQueue.then(
        () => service.writeSessionTerminal(terminalId, data),
        () => service.writeSessionTerminal(terminalId, data),
      ).catch(fail)
    })
    const resize = (): void => {
      if (!active) return
      try { fit.fit() } catch { return }
      const terminalId = terminalIdRef.current
      if (terminalId === undefined) return
      const grid = boundedGrid(xterm)
      void service.resizeSessionTerminal(terminalId, grid.cols, grid.rows).catch(fail)
    }
    const resizeObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(resize)
    resizeObserver?.observe(host)

    const initial = boundedGrid(xterm)
    void service.openSessionTerminal(String(sessionId), initial.cols, initial.rows).then(async opened => {
      if (!active) return
      terminalIdRef.current = opened.terminalId
      setPid(opened.pid)
      setPanelState('running')
      resize()
      xterm.focus()
      while (active && !abort.signal.aborted) {
        const result = await service.readSessionTerminal(opened.terminalId, cursor, abort.signal)
        if (!active) return
        if (result.reset) xterm.reset()
        if (result.data !== '') xterm.write(result.data)
        cursor = result.cursor
        if (result.exited) {
          setPanelState('exited')
          xterm.write(`\r\n\x1b[90m[${t('terminal.exited', { code: result.exitCode ?? result.signal ?? '-' })}]\x1b[0m\r\n`)
          return
        }
      }
    }).catch(cause => {
      if (abort.signal.aborted || (cause instanceof DOMException && cause.name === 'AbortError')) return
      fail()
    })

    return () => {
      active = false
      abort.abort()
      resizeObserver?.disconnect()
      input.dispose()
      fit.dispose()
      xterm.dispose()
      terminalIdRef.current = undefined
    }
  }, [service, sessionId, t])

  const stop = (): void => {
    const terminalId = terminalIdRef.current
    if (terminalId === undefined) return
    void service.closeSessionTerminal(terminalId).then(() => {
      terminalIdRef.current = undefined
      setPanelState('exited')
    }).catch(() => { setError(true); setPanelState('failed') })
  }

  const stateLabel = error
    ? t('terminal.failed')
    : panelState === 'starting'
      ? t('terminal.starting')
      : panelState === 'running'
        ? t('terminal.running')
        : t('terminal.stopped')
  const beginResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const startY = event.clientY
    const startHeight = height
    const move = (next: PointerEvent): void => {
      const maximum = Math.max(220, window.innerHeight - 140)
      setHeight(Math.max(220, Math.min(maximum, startHeight + startY - next.clientY)))
    }
    const finish = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish, { once: true })
    window.addEventListener('pointercancel', finish, { once: true })
  }

  const panelStyle = { left: bounds.left, width: bounds.width, bottom: bounds.bottom, height } as CSSProperties
  return createPortal(<section className="dcu-terminal-panel" style={panelStyle} role="region" aria-label={t('terminal.panel')}>
    <style>{stylesheet}</style>
    <div className="dcu-terminal-resize-handle" role="separator" aria-orientation="horizontal" aria-label={t('terminal.resize')} onPointerDown={beginResize} />
    <header className="dcu-terminal-header"><span className="dcu-terminal-title">{t('terminal.title')}</span>{pid !== undefined && <span className="dcu-terminal-meta">PID {pid}</span>}<span className="dcu-terminal-spacer" /><span className="dcu-terminal-state" data-error={error || undefined}>{stateLabel}</span><button className="dcu-terminal-control" type="button" title={t('terminal.stop')} aria-label={t('terminal.stop')} disabled={panelState !== 'running'} onClick={stop}><StopIcon /></button><button className="dcu-terminal-control" type="button" title={t('terminal.hide')} aria-label={t('terminal.hide')} onClick={onHide}><CloseIcon /></button></header>
    <div ref={hostRef} className="dcu-terminal-host" />
  </section>, document.body)
}

/** Codex-style header action that toggles a session-scoped terminal inside the app. */
export function DesktopTerminalButton(props: DesktopTerminalButtonProps) {
  const { t } = props
  const anchorRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [conversationRoot, setConversationRoot] = useState<HTMLElement>()
  const label = open ? t('terminal.hide') : t('terminal.open')

  useEffect(() => {
    if (!open) {
      setConversationRoot(undefined)
      return
    }
    const root = anchorRef.current?.closest<HTMLElement>('[data-phase]')
    if (root !== null && root !== undefined) setConversationRoot(root)
  }, [open])

  useEffect(() => {
    const toggle = (event: KeyboardEvent): void => {
      if (!event.ctrlKey || event.metaKey || event.altKey || event.key !== '`') return
      event.preventDefault()
      setOpen(value => !value)
    }
    window.addEventListener('keydown', toggle)
    return () => { window.removeEventListener('keydown', toggle) }
  }, [])

  return <div ref={anchorRef} className="dcu-session-terminal"><style>{stylesheet}</style><button type="button" className="dcu-session-terminal-button" aria-label={label} title={`${label} (Ctrl+\`)`} data-open={open || undefined} onClick={() => { setOpen(value => !value) }}><TerminalIcon /></button>{open && conversationRoot !== undefined && <DesktopTerminalPanel {...props} conversationRoot={conversationRoot} onHide={() => { setOpen(false) }} />}</div>
}
