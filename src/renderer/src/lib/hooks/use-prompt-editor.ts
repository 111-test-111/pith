import { useCallback, useImperativeHandle, useLayoutEffect, useRef, type FormEvent, type MouseEvent, type Ref } from 'react'

type UndoAction = (applied: boolean) => void

interface EditorHistory {
  mutations: MutationObserver
  undo: UndoAction[]
  redo: UndoAction[]
}

/** Plain-text offsets only: the mode chip is a sibling, never part of the draft. */
export interface PromptEditorHandle {
  readonly value: string
  readonly selectionStart: number
  readonly hasEmptyCaret: boolean
  focus: (options?: FocusOptions) => void
  focusAtEnd: () => void
  replaceRange: (start: number, end: number, text: string) => boolean
  registerUndo: (action: UndoAction) => void
}

/** Chromium represents the final caret host as either BR or LF (notably
 * after native paste). innerText includes it in both cases; it isn't a draft
 * newline. An intentional trailing newline has a second, empty caret line. */
function readText(editor: HTMLElement): string {
  return editor.innerText.replace(/\n$/, '')
}

function selectionOffsets(editor: HTMLElement): [number, number] | null {
  const selection = window.getSelection()
  if (!selection?.rangeCount) return null
  const range = selection.getRangeAt(0)
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null
  const before = document.createRange()
  before.selectNodeContents(editor)
  before.setEnd(range.startContainer, range.startOffset)
  const start = before.toString().length
  return [start, start + range.toString().length]
}

function selectOffsets(editor: HTMLElement, start: number, end: number) {
  const point = (offset: number): [Node, number] => {
    const end: [Node, number] = [editor, Math.max(0, editor.childNodes.length - 1)]
    if (offset >= readText(editor).length && editor.lastChild?.nodeName === 'BR') return end
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
    let remaining = Math.max(0, offset)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = node.textContent?.length ?? 0
      if (remaining <= length) return [node, remaining]
      remaining -= length
    }
    // The final BR is the browser's empty-line caret host, not draft content.
    return end
  }
  const range = document.createRange()
  range.setStart(...point(start))
  range.setEnd(...point(end))
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

/**
 * Native plaintext editing for beUI's PromptInput. React owns the chip/chrome;
 * Chromium owns the editable subtree, selection, IME and undo transactions.
 * A trailing BR gives even an empty draft/last line a real caret position.
 * No app sentinel characters, synthetic indent, measurement mirror or
 * per-input DOM rebuild. readText omits only the browser's final caret host.
 */
export function usePromptEditor({ value, onValueChange, inputRef, editorKey, minRows, maxRows }: {
  value: string
  onValueChange: (value: string) => void
  inputRef?: Ref<PromptEditorHandle>
  editorKey?: number
  minRows: number
  maxRows: number
}) {
  const editorRef = useRef<HTMLSpanElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const history = useRef<EditorHistory | null>(null)
  const restoreFocus = useRef(false)
  const composing = useRef(false)

  const setEditorRef = useCallback((editor: HTMLSpanElement | null) => {
    if (!editor) restoreFocus.current = document.activeElement === editorRef.current
    editorRef.current = editor
  }, [])

  useImperativeHandle(inputRef, () => ({
    get value() { return editorRef.current ? readText(editorRef.current) : '' },
    get selectionStart() {
      const editor = editorRef.current
      return editor ? Math.min(selectionOffsets(editor)?.[0] ?? readText(editor).length, readText(editor).length) : 0
    },
    get hasEmptyCaret() {
      const editor = editorRef.current
      if (!editor?.isContentEditable || composing.current || document.activeElement !== editor || readText(editor)) return false
      const range = selectionOffsets(editor)
      return range?.[0] === 0 && range[1] === 0
    },
    focus: options => editorRef.current?.focus(options),
    focusAtEnd: () => {
      const editor = editorRef.current
      if (!editor?.isContentEditable) return
      editor.focus({ preventScroll: true })
      const end = readText(editor).length
      selectOffsets(editor, end, end)
      const viewport = viewportRef.current
      if (viewport) viewport.scrollTop = viewport.scrollHeight
    },
    replaceRange: (start, end, text) => {
      const editor = editorRef.current
      if (!editor?.isContentEditable) return false
      editor.focus({ preventScroll: true })
      selectOffsets(editor, start, end)
      // Chromium's editing command commits text + selection + undo together
      // and emits the same input event as typing. A delayed React rewrite
      // followed by rAF selection would race the user's next keystroke.
      return document.execCommand('insertText', false, text)
    },
    registerUndo: action => {
      const editor = editorRef.current
      if (!editor?.isContentEditable) return
      editor.focus({ preventScroll: true })
      const selection = window.getSelection()
      if (!selection) return
      if (!editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) {
        const end = readText(editor).length
        selectOffsets(editor, end, end)
      }
      const { anchorNode, anchorOffset, focusNode, focusOffset, isCollapsed } = selection
      if (!anchorNode || !focusNode) return

      // In Chromium's plaintext host a comment registers a native undo step
      // with no lasting DOM mutation. It also ends any preceding typing group.
      if (!isCollapsed) selection.collapseToEnd()
      const registered = document.execCommand('insertHTML', false, '<!-- -->')
      if (!isCollapsed) selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
      if (!registered) return

      if (!history.current) {
        const mutations = new MutationObserver(() => {})
        mutations.observe(editor, { childList: true, characterData: true, subtree: true })
        history.current = { mutations, undo: [], redo: [] }
      }
      history.current.undo.push(action)
    }
  }), [])

  // Only an external reset (send/recall/attachment removal) replaces the DOM.
  // An echoed input must leave native undo and an active composition intact.
  useLayoutEffect(() => {
    const editor = editorRef.current
    if (!editor || composing.current) return
    if (!editor.childNodes.length || readText(editor) !== value) {
      const selection = selectionOffsets(editor)
      editor.replaceChildren(...(value ? [document.createTextNode(value)] : []), document.createElement('br'))
      if (selection) selectOffsets(editor, Math.min(selection[0], value.length), Math.min(selection[1], value.length))
    }
    if (restoreFocus.current) {
      restoreFocus.current = false
      if (editor.isContentEditable) {
        editor.focus({ preventScroll: true })
        selectOffsets(editor, value.length, value.length)
      }
    }
  }, [value, editorKey])

  useLayoutEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    // At the draft boundary there is no character to delete. Chromium may
    // otherwise consume the caret-host BR itself. Keep this structural node
    // out of deletion transactions.
    const beforeInput = (event: InputEvent) => {
      if (event.isComposing || !event.inputType.startsWith('delete')) return
      const offsets = selectionOffsets(editor)
      if (!offsets || offsets[0] !== offsets[1]) return
      if ((event.inputType.endsWith('Backward') && offsets[0] === 0) ||
          (event.inputType.endsWith('Forward') && offsets[0] >= readText(editor).length)) event.preventDefault()
    }
    editor.addEventListener('beforeinput', beforeInput)
    return () => {
      editor.removeEventListener('beforeinput', beforeInput)
      history.current?.mutations.disconnect()
      history.current = null
      composing.current = false
    }
  }, [editorKey])

  const resize = useCallback(() => {
    const viewport = viewportRef.current
    const content = contentRef.current
    if (!viewport || !content) return
    const style = getComputedStyle(viewport)
    const line = Number.parseFloat(style.lineHeight)
    const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
    const height = `${Math.min(Math.max(content.offsetHeight, minRows * line), maxRows * line) + padding}px`
    if (viewport.style.height !== height) viewport.style.height = height
  }, [minRows, maxRows])

  useLayoutEffect(() => {
    resize()
    const editor = editorRef.current
    const viewport = viewportRef.current
    if (!value || !editor || !viewport || document.activeElement !== editor) return
    if (viewport.scrollHeight <= viewport.clientHeight) return
    // Chromium reveals the caret, but can leave the last line under the scroll fade.
    const selection = selectionOffsets(editor)
    if (selection && selection[0] === value.length && selection[1] === value.length) {
      viewport.scrollTop = viewport.scrollHeight
    }
  }, [resize, value])
  useLayoutEffect(() => {
    const content = contentRef.current
    if (!content) return
    const observer = new ResizeObserver(resize)
    observer.observe(content)
    return () => observer.disconnect()
  }, [resize])

  const publish = () => onValueChange(editorRef.current ? readText(editorRef.current) : '')
  const onInput = (event: FormEvent<HTMLSpanElement>) => {
    const timeline = history.current
    if (timeline) {
      const { inputType } = event.nativeEvent as InputEvent
      const changed = timeline.mutations.takeRecords().length > 0
      if (inputType === 'historyUndo' || inputType === 'historyRedo') {
        // Typing and even same-text replacements mutate the editable DOM.
        if (!changed) {
          const isUndo = inputType === 'historyUndo'
          const action = (isUndo ? timeline.undo : timeline.redo).pop()
          if (action) {
            (isUndo ? timeline.redo : timeline.undo).push(action)
            action(!isUndo)
            return
          }
        }
      } else {
        timeline.redo.length = 0
      }
    }
    publish()
  }

  // The whole field remains clickable, including the empty minRows area
  // and the end of a short line.
  const onMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    const editor = editorRef.current
    if (!editor?.isContentEditable || event.defaultPrevented || event.button !== 0) return
    if (editor.contains(event.target as Node) || (event.target as Element).closest('button')) return
    event.preventDefault()
    editor.focus({ preventScroll: true })
    const point = document.caretPositionFromPoint(event.clientX, event.clientY)
    const selection = window.getSelection()
    if (point && editor.contains(point.offsetNode)) {
      if (event.shiftKey && selection?.anchorNode && editor.contains(selection.anchorNode)) {
        selection.extend(point.offsetNode, point.offset)
      } else selection?.setPosition(point.offsetNode, point.offset)
    } else {
      const first = editor.getClientRects()[0]
      const offset = first && event.clientY < first.bottom && event.clientX < first.left ? 0 : readText(editor).length
      const anchor = event.shiftKey && selection?.anchorNode && editor.contains(selection.anchorNode)
        ? [selection.anchorNode, selection.anchorOffset] as const : null
      selectOffsets(editor, offset, offset)
      if (anchor && selection?.focusNode) selection.setBaseAndExtent(...anchor, selection.focusNode, selection.focusOffset)
    }
  }

  return {
    editorRef, setEditorRef, viewportRef, contentRef, onMouseDown, onInput,
    onCompositionStart: () => { composing.current = true },
    onCompositionEnd: () => { composing.current = false; publish() }
  }
}
