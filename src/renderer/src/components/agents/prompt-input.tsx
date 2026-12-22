// local patch (pi-app): shared scalable typography for content and code.
// local patch (pi-app): the model trigger and option labels share one text role.
// local patch (pi-app): keep UI frames and focus rings in this component at 1px.
"use client";
// beui.dev/components/agents/chat-app

// local patch (pi-app): use the shared icon adapter and size scale.
import { Plus, Send, Stop } from "@/lib/icons";
import { UI_ICON_SIZE } from "@/lib/icon-metrics";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type HTMLAttributes,
  type Ref,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/motion/button";
import {
  MorphPopover,
  MorphPopoverContent,
  MorphPopoverTrigger,
} from "@/components/motion/popover-morph";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/motion/select";
import { SPRING_SWAP } from "@/lib/ease";
// local patch (pi-app): the height glide honours the app's own reduced motion
// switch (the vendored `useReducedMotion` above is the OS signal).
import { useReduceMotion } from "@/lib/reduce-motion";
// local patch (pi-app): native plaintext editing preserves selection and undo.
import { usePromptEditor, type PromptEditorHandle } from "@/lib/hooks/use-prompt-editor";
import { useScrollFade } from "@/lib/hooks/use-scroll-fade";
import { cn } from "@/lib/utils";

export interface PromptModel {
  value: string;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface PromptAction {
  value: string;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

// local patch (pi-app): events belong to the inline plaintext editing host.
export interface PromptInputProps extends Omit<
  HTMLAttributes<HTMLSpanElement>,
  "value" | "defaultValue" | "onChange" | "onSubmit" | "children"
> {
  // local patch (pi-app): the editable span exposes plain-text selection offsets.
  inputRef?: Ref<PromptEditorHandle>;
  // local patch (pi-app): each draft has its own native edit history.
  editorKey?: number;
  disabled?: boolean;
  placeholder?: string;
  // local patch (pi-app): the preview stays outside the editable draft.
  suggestion?: { text: string; description: string; accept: () => boolean };
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  models?: PromptModel[];
  model?: string;
  defaultModel?: string;
  onModelChange?: (model: string) => void;
  actions?: PromptAction[];
  onAction?: (action: string) => void;
  onSubmit?: (value: string, model?: string) => void | Promise<void>;
  // local patch (pi-app): while `loading` (agent busy), submit routes here
  // instead of being dropped — Enter / the send button queue the message as a
  // steer or follow-up; the button then shows a queue arrow, not stop.
  onQueueSubmit?: (value: string, model?: string) => void | Promise<void>;
  loading?: boolean;
  // local patch (pi-app): wait for session tools without disabling draft editing.
  submitDisabled?: boolean;
  // local patch (pi-app): pane editors keep Escape away from the main chat.
  mainComposer?: boolean;
  // local patch (pi-app): the resend editor keeps plain Enter for newlines.
  submitShortcut?: "enter" | "mod-enter";
  submitLabel?: string;
  stopLabel?: string;
  onStop?: () => void;
  minRows?: number;
  maxRows?: number;
  leadingAction?: ReactNode;
  // local patch (pi-app): contextIndicator slot so the app can mount its
  // context-usage ring immediately left of the send button (the controls
  // row's bottom-right cluster).
  contextIndicator?: ReactNode;
  // local patch (pi-app): dialog actions can sit next to submit in the same row.
  beforeSubmit?: ReactNode;
  // local patch (pi-app): attachment previews (images, file cards) render
  // INSIDE the frame, above the first text line — pasting grows the input
  // itself instead of stacking a strip above it.
  attachments?: ReactNode;
  // local patch (pi-app): context such as a quoted message does not make a draft sendable by itself.
  draftPreview?: ReactNode;
  className?: string;
}

// local patch (pi-app): never accept text that is outside the visible field,
// including a dialog-sized window or a composer clipped by its layout.
function isSuggestionFullyVisible(preview: HTMLElement): boolean {
  const document = preview.ownerDocument;
  const range = document.createRange();
  range.selectNodeContents(preview);
  const bounds = range.getBoundingClientRect();
  if (!bounds.width || !bounds.height || bounds.left < 0 || bounds.top < 0 ||
      bounds.right > document.documentElement.clientWidth || bounds.bottom > document.documentElement.clientHeight) return false;
  for (let ancestor = preview.parentElement; ancestor; ancestor = ancestor.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(ancestor);
    if (overflowX === 'visible' && overflowY === 'visible') continue;
    const rect = ancestor.getBoundingClientRect();
    const left = rect.left + ancestor.clientLeft, top = rect.top + ancestor.clientTop;
    if (overflowX !== 'visible' && (bounds.left < left || bounds.right > left + ancestor.clientWidth)) return false;
    if (overflowY !== 'visible' && (bounds.top < top || bounds.bottom > top + ancestor.clientHeight)) return false;
  }
  return true;
}

export function PromptInput({
  inputRef,
  editorKey,
  value,
  defaultValue = "",
  onValueChange,
  models = [],
  model,
  defaultModel,
  onModelChange,
  actions = [],
  onAction,
  onSubmit,
  onQueueSubmit,
  loading = false,
  submitDisabled = false,
  mainComposer = true,
  submitShortcut = "enter",
  submitLabel,
  stopLabel = "Stop generating",
  onStop,
  minRows = 2,
  maxRows = 8,
  leadingAction,
  contextIndicator,
  beforeSubmit,
  attachments,
  draftPreview,
  className,
  disabled,
  placeholder = "Ask the agent to do something…",
  suggestion,
  "aria-label": ariaLabel = "Prompt",
  onKeyDown,
  onCompositionStart,
  onCompositionEnd,
  ...editorProps
}: PromptInputProps) {
  const reduce = useReducedMotion() ?? false;
  // local patch (pi-app): the app-level reduced motion switch (not the OS signal
  // above) decides whether a draft's height change glides or lands instantly.
  const appReduceMotion = useReduceMotion();
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [internalModel, setInternalModel] = useState(
    defaultModel ?? models[0]?.value,
  );
  const [actionsOpen, setActionsOpen] = useState(false);
  const currentValue = value ?? internalValue;
  const suggestionId = useId();
  const suggestionRef = useRef<HTMLSpanElement>(null);
  const visibleSuggestion = currentValue || disabled ? undefined : suggestion;
  const currentModelValue = model ?? internalModel;
  const currentModel = models.find(
    (option) => option.value === currentModelValue,
  );
  // local patch (pi-app): a draft containing only attachments can be sent.
  const hasDraft = Boolean(currentValue.trim() || attachments);
  const canSubmit = hasDraft && !disabled && !submitDisabled && !loading;
  // local patch (pi-app): a non-empty draft can be queued while streaming.
  const canQueue = Boolean(onQueueSubmit) && hasDraft && !disabled && !submitDisabled;

  const setValue = (next: string) => {
    if (value === undefined) setInternalValue(next);
    onValueChange?.(next);
  };
  // local patch (pi-app): Chromium owns editing/IME/undo. A preview can exceed
  // the draft’s row cap; CSS bounds its growth in short windows.
  const editor = usePromptEditor({ value: currentValue, onValueChange: setValue, inputRef, editorKey, minRows,
    maxRows: visibleSuggestion ? Infinity : maxRows });
  const { maskImage } = useScrollFade(editor.viewportRef, { contentRef: editor.contentRef });

  const setModel = (next: string) => {
    if (model === undefined) setInternalModel(next);
    onModelChange?.(next);
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const prompt = currentValue.trim();
    if (!hasDraft || disabled || submitDisabled) return;
    if (loading) {
      if (!onQueueSubmit) return;
      onQueueSubmit(prompt, currentModelValue);
      editor.editorRef.current?.focus({ preventScroll: true });
      return;
    }

    onSubmit?.(prompt, currentModelValue);
    if (value === undefined) setInternalValue("");
    editor.editorRef.current?.focus({ preventScroll: true });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    onKeyDown?.(event);
    if (visibleSuggestion && !event.defaultPrevented && (event.key === 'Tab' || event.key === 'ArrowRight') &&
        !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229 && !event.repeat &&
        !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && suggestionRef.current &&
        isSuggestionFullyVisible(suggestionRef.current) && visibleSuggestion.accept()) {
      event.preventDefault();
      return;
    }
    if (
      event.defaultPrevented ||
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229 ||
      (submitShortcut === "mod-enter" && !event.metaKey && !event.ctrlKey)
    ) {
      return;
    }
    event.preventDefault();
    submit();
  };

  return (
    <form
      onSubmit={submit}
      className={cn(
        // local patch (pi-app): one multiline frame with a stable border on focus.
        "relative w-full rounded-card border border-input bg-background p-2",
        disabled && "opacity-60",
        className,
      )}
    >
      {draftPreview || attachments ? (
        // local patch (pi-app): the tray sits in the frame's flow, so the
        // input grows by exactly the previews' height.
        <div className="mb-1 flex flex-wrap items-center gap-2 px-1 pt-0.5">
          {draftPreview}
          {attachments}
        </div>
      ) : null}
      {/* local patch (pi-app): glide while editing, but collapse an emptied
          draft immediately so sending doesn't drag the live edge downward. */}
      <div
        ref={editor.viewportRef}
        data-prompt-viewport=""
        onMouseDown={editor.onMouseDown}
        className="w-full overflow-y-auto bg-transparent px-2 pt-1.5 text-content text-foreground"
        style={{ maskImage, maxHeight: visibleSuggestion ? '50vh' : undefined,
          transition: !appReduceMotion && currentValue ? "height 120ms ease-out" : undefined }}
      >
        <div ref={editor.contentRef} className={cn("relative whitespace-pre-wrap [overflow-wrap:anywhere]", visibleSuggestion && "grid")}>
          {/* local patch (pi-app): share the editor's first line and let the
              suggestion wrap outside the native selection and undo history. */}
          {visibleSuggestion ? <>
            <span ref={suggestionRef} aria-hidden="true" data-composer-prediction="" className="pointer-events-none col-start-1 row-start-1 min-w-0 select-none pr-px text-muted-foreground">{visibleSuggestion.text}</span>
            <span id={suggestionId} className="sr-only">{visibleSuggestion.description}</span>
          </> : !currentValue ? <span aria-hidden="true" className="pointer-events-none absolute text-muted-foreground/55">{placeholder}</span> : null}
          <span
            {...editorProps}
            key={editorKey}
            ref={editor.setEditorRef}
            data-prompt-editor=""
            // The stop-run Escape is the app dispatcher's only bare-key
            // command; it fires from THIS field (pi parity) but from no
            // other input (see shortcut-dispatcher).
            data-main-composer={mainComposer ? "" : undefined}
            role="textbox"
            aria-multiline="true"
            aria-label={ariaLabel}
            aria-describedby={visibleSuggestion ? suggestionId : editorProps["aria-describedby"]}
            aria-placeholder={placeholder}
            aria-disabled={disabled || undefined}
            contentEditable={disabled ? false : "plaintext-only"}
            suppressContentEditableWarning
            tabIndex={disabled ? -1 : 0}
            onInput={editor.onInput}
            onCompositionStart={event => { editor.onCompositionStart(); onCompositionStart?.(event); }}
            onCompositionEnd={event => { editor.onCompositionEnd(); onCompositionEnd?.(event); }}
            onKeyDown={handleKeyDown}
            // local patch (pi-app): macOS Pinyin's English candidates can put
            // the selection past the preedit text. A block editing host keeps
            // Chromium from resolving that position into the next control.
            className={cn("block pr-px outline-none", visibleSuggestion && "col-start-1 row-start-1 min-w-0 self-start")}
          />
        </div>
      </div>

      <div className="mt-1 flex min-h-8 items-center gap-1">
        {actions.length ? (
          <MorphPopover open={actionsOpen} onOpenChange={setActionsOpen}>
            <MorphPopoverTrigger>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={disabled || loading}
                aria-label="Add to prompt"
                // local patch (pi-app): the icon control keeps the shared
                // control radius rather than a capsule; only the size is overridden.
                className="size-8"
              >
                <motion.span
                  aria-hidden="true"
                  animate={{ rotate: actionsOpen ? 45 : 0 }}
                  transition={reduce ? { duration: 0 } : SPRING_SWAP}
                >
                  <Plus className="size-4" />
                </motion.span>
              </Button>
            </MorphPopoverTrigger>

            <MorphPopoverContent
              side="top"
              align="start"
              sideOffset={8}
              // local patch (pi-app): the options surface consumes the theme scale.
              radius="var(--app-radius-card)"
              className="w-56 p-1.5"
            >
              {actions.map((action) => (
                <button
                  key={action.value}
                  type="button"
                  disabled={action.disabled}
                  onClick={() => {
                    onAction?.(action.value);
                    setActionsOpen(false);
                  }}
                  // local patch (pi-app): single-line rows — icon and entry
                  // name only, the second-line explanation is dropped.
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:bg-muted disabled:pointer-events-none disabled:opacity-50"
                >
                  {action.icon ? (
                    <span className="grid size-5 shrink-0 place-items-center text-muted-foreground [&_svg]:size-4">
                      {action.icon}
                    </span>
                  ) : null}
                  <span className="min-w-0 text-sm text-foreground">
                    {action.label}
                  </span>
                </button>
              ))}
            </MorphPopoverContent>
          </MorphPopover>
        ) : null}
        {leadingAction}
        {models.length ? (
          <Select
            value={currentModelValue}
            onValueChange={setModel}
            disabled={disabled || loading}
            textClassName="text-xs"
            className="min-w-0"
          >
            {/* local patch (pi-app): preserve the shared value picker frame. */}
            <SelectTrigger className="w-auto max-w-52 px-2">
              <span className="flex min-w-0 items-center gap-1.5">
                {currentModel?.icon ? (
                  <span className="grid size-4 shrink-0 place-items-center text-muted-foreground [&_svg]:size-3.5">
                    {currentModel.icon}
                  </span>
                ) : null}
                <span className="truncate text-muted-foreground">
                  {currentModel?.label ?? "Choose model"}
                </span>
              </span>
            </SelectTrigger>
            {/* local patch (pi-app): retain the shared menu outline and shadow. */}
            <SelectContent className="right-auto w-52">
              {models.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className="py-2"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {option.icon ? (
                      <span className="grid size-5 shrink-0 place-items-center text-muted-foreground [&_svg]:size-4">
                        {option.icon}
                      </span>
                    ) : null}
                    <span className="min-w-0 truncate text-foreground">
                      {option.label}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {/* local patch (pi-app): contextIndicator joins the send button in a
            right-aligned cluster — the ring sits immediately left of send at
            the controls row's bottom-right corner. */}
        <div className="ml-auto flex items-center gap-1.5">
          {contextIndicator}
          {beforeSubmit}
          {/* local patch (pi-app): while loading, the button queues a non-empty
              draft (submit path) and only falls back to stop when it is empty —
              send doubles as queue-while-busy, like pi's TUI. */}
          {/* local patch (pi-app): the send control is a quiet glyph button, not
              a filled primary square — the shape only appears as a faded wash on
              hover, so the composer's corner stays calm. Send uses an accent
              glyph on the neutral button fill; stop uses the error red for both.
              It keeps the shared icon-control radius, not a capsule. */}
          <Button
            type={loading && !canQueue ? "button" : "submit"}
            variant="ghost"
            size="icon"
            disabled={loading && !canQueue ? !onStop : !canQueue && !canSubmit}
            aria-label={loading && !canQueue ? stopLabel : submitLabel ?? (loading ? "Queue message" : "Send prompt")}
            onClick={loading && !canQueue ? onStop : undefined}
            className={cn(
              "size-8 disabled:opacity-40",
              // local patch (pi-app): the stop state wears the error red —
              // glyph and frame wash alike — so the control never flashes the
              // accent under a red glyph, in either theme.
              loading && !canQueue
                ? "text-destructive hover:bg-destructive/10 hover:text-destructive"
                : "text-primary hover:bg-muted hover:text-primary",
            )}
          >
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={loading ? (canQueue ? "queue" : "stop") : "send"}
                initial={reduce ? { opacity: 1 } : { opacity: 0, y: 3, scale: 0.8 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -3, scale: 0.8 }}
                transition={reduce ? { duration: 0 } : SPRING_SWAP}
                className="grid place-items-center"
              >
                {loading && !canQueue ? (
                  // local patch (pi-app): send/stop share the 20px primary-action
                  // canvas. The stop wears the ban mark, stroked so it stays
                  // legible in the error red.
                  <Stop size={UI_ICON_SIZE.primary} />
                ) : (
                  <Send size={UI_ICON_SIZE.primary} />
                )}
              </motion.span>
            </AnimatePresence>
          </Button>
        </div>
      </div>
    </form>
  );
}
