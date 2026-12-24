// local patch (pi-app): shared scalable typography and code surface colors.
// local patch (pi-app): keep UI frames and focus rings in this component at 1px.
"use client";
// beui.dev/components/agents/chat-app

// local patch (pi-app): use the shared UI icon adapter.
import { Check, Copy, FileCode2, WrapText } from "@/lib/icons";
import { motion, useReducedMotion } from "motion/react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type AgentCodeLanguage,
  AgentCodeLine,
  useAgentCodeTokens,
} from "@/components/agents/agent-code";
import { SPRING_PRESS } from "@/lib/ease";
import { cn } from "@/lib/utils";
// local patch (pi-app): clip only at whole code lines when the size changes.
import { codeLineHeight, useCodeFontSize } from "@/lib/typography";

type CodeBlockStatus = "streaming" | "complete";

export interface CodeBlockProps {
  code: string;
  language?: AgentCodeLanguage;
  // local patch (pi-app): keep the notebook kernel label even when it has no grammar.
  languageLabel?: string;
  filename?: ReactNode;
  status?: CodeBlockStatus;
  showLineNumbers?: boolean;
  highlightLines?: number[];
  // local patch (pi-app): notebook cells scroll with the document and bound highlighting.
  maxHeight?: number | null;
  highlight?: boolean;
  wrap?: boolean;
  // local patch (pi-app): app-owned headers can control the live wrap mode.
  onWrapChange?: (wrap: boolean) => void;
  wrapLabel?: string;
  copyable?: boolean;
  // local patch (pi-app): app-owned callers can supply localized action labels.
  copyLabel?: string;
  copiedLabel?: string;
  // local patch (pi-app): app compositions can own one shared header.
  showHeader?: boolean;
  // local patch (pi-app): fenced diffs share the code header and raw copy action.
  headerAction?: ReactNode;
  body?: ReactNode;
  onCopy?: () => void | Promise<void>;
  className?: string;
}

export function CodeBlock({
  code,
  language = "typescript",
  languageLabel = language,
  filename,
  status = "complete",
  showLineNumbers = true,
  highlightLines = [],
  maxHeight = 280,
  highlight = true,
  wrap = false,
  onWrapChange,
  wrapLabel = "Wrap lines",
  copyable = true,
  copyLabel = "Copy code",
  copiedLabel = "Copied",
  showHeader = true,
  headerAction,
  body,
  onCopy,
  className,
}: CodeBlockProps) {
  const reduce = useReducedMotion() ?? false;
  const rowHeight = codeLineHeight(useCodeFontSize());
  const viewportHeight = maxHeight === null
    ? undefined
    : Math.max(rowHeight, Math.floor((maxHeight - 16) / rowHeight) * rowHeight) + 16;
  const viewportRef = useRef<HTMLDivElement>(null);
  const copyTimer = useRef<number | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  // local patch (pi-app): preserve the standalone toggle while allowing a
  // shared app header to control wrapping without remounting the source.
  const [internalWrapped, setWrapped] = useState(wrap);
  const wrapped = onWrapChange ? wrap : internalWrapped;
  const streaming = status === "streaming";
  // local patch (pi-app): skip shiki while the block is still streaming —
  // lines render as plain text and get highlighted once on completion.
  const tokens = useAgentCodeTokens(body ? "" : code, language, !body && !streaming && highlight);
  const highlighted = useMemo(
    () => new Set(highlightLines),
    [highlightLines],
  );
  let offset = 0;
  const lines = body ? [] : code.split("\n").map((content) => {
    const line = { content, offset };
    offset += content.length + 1;
    return line;
  });
  const gutterWidth = `max(2.75rem, calc(${String(lines.length).length}ch + 1rem))`;

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !streaming) return;

    const frame = requestAnimationFrame(() => {
      if (viewport.scrollHeight <= viewport.clientHeight) return;
      if (typeof viewport.scrollTo === "function") {
        viewport.scrollTo({
          top: viewport.scrollHeight,
          behavior: reduce ? "auto" : "smooth",
        });
      } else {
        viewport.scrollTop = viewport.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(frame);
  });

  const handleCopy = useCallback(async () => {
    if (onCopy) await onCopy();
    else await navigator.clipboard?.writeText(code);

    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
  }, [code, onCopy]);

  return (
    <div
      data-code-block=""
      data-state={status}
      aria-busy={streaming}
      className={cn(
        "w-full overflow-hidden rounded-card bg-code-bg text-sm",
        className,
      )}
    >
      {showHeader ? <div className="flex h-10 items-center gap-2.5 bg-code-banner px-3">
        <FileCode2
          aria-hidden="true"
          className="size-3.5 shrink-0 text-text-secondary"
        />
        {filename ? (
          <span className="min-w-0 truncate font-mono text-xs text-text-primary">
            {filename}
          </span>
        ) : null}
        <span className="min-w-0 truncate text-micro font-medium uppercase tracking-wide text-text-secondary">
          {languageLabel}
        </span>
        <motion.button
          type="button"
          aria-label={wrapLabel}
          aria-pressed={wrapped}
          title={wrapLabel}
          onClick={() => onWrapChange ? onWrapChange(!wrapped) : setWrapped(!wrapped)}
          transition={SPRING_PRESS}
          className={cn(
            "ml-auto grid size-7 shrink-0 place-items-center rounded-icon text-text-secondary outline-none transition-colors hover:bg-interactive-hover hover:text-text-primary focus-visible:ring-1 focus-visible:ring-ring",
            wrapped && "bg-surface-selected text-text-primary",
          )}
        >
          <WrapText className="size-3.5" />
        </motion.button>
        {headerAction}
        {copyable || onCopy ? (
          <motion.button
            type="button"
            aria-label={copied ? copiedLabel : copyLabel}
            title={copied ? copiedLabel : copyLabel}
            onClick={handleCopy}
            // local patch (pi-app): no press scale — a label icon button must not
            // dip inward while pressed (see `button/base`).
            transition={SPRING_PRESS}
            // local patch (pi-app): single-icon controls share the regular
            // control radius rather than a capsule (see rounded-icon).
            className="grid size-7 shrink-0 place-items-center rounded-icon text-text-secondary outline-none transition-colors hover:bg-interactive-hover hover:text-text-primary focus-visible:ring-1 focus-visible:ring-ring"
          >
            {copied ? (
              <Check className="size-3.5" />
            ) : (
              <Copy className="size-3.5" />
            )}
          </motion.button>
        ) : null}
      </div> : null}

      {body ?? <div
        ref={viewportRef}
        role={streaming ? "log" : undefined}
        aria-live={streaming ? "polite" : undefined}
        className="scrollbar-hide overflow-auto border-t border-transparent py-2"
        style={{ maxHeight: viewportHeight }}
      >
        {/* local patch (pi-app): marked so StreamingResponse's raw-markdown
            `[&_pre]` framing skips this pre — CodeBlock frames itself. */}
        <pre
          data-code-block-pre=""
          className={cn(
            // local patch (pi-app): uncoloured code retains primary content contrast.
            "m-0 font-mono text-code text-foreground",
            // A wrapped block measures itself against the viewport; an
            // unwrapped one sizes to its longest line and scrolls sideways.
            !wrapped && "min-w-max",
          )}
        >
          <code>
            {lines.map((line, index) => {
              const lineNumber = index + 1;
              // local patch (pi-app): tint diff snippets, not unified patch file headers.
              const change = language === "diff" && !/^(?:\+{3}|-{3})(?:\s|$)/.test(line.content)
                ? line.content[0] === "+" ? "added" : line.content[0] === "-" ? "removed" : undefined
                : undefined;
              return (
                <span
                  key={line.offset}
                  data-code-diff={change}
                  className={cn(
                    "grid min-h-[var(--app-line-code)]",
                    !showLineNumbers && "grid-cols-1",
                    highlighted.has(lineNumber) && "bg-code-highlight",
                  )}
                  style={showLineNumbers ? { gridTemplateColumns: `${gutterWidth} minmax(0,1fr)` } : undefined}
                >
                  {showLineNumbers ? (
                    <span className="select-none pr-3 text-right tabular-nums text-text-secondary">
                      {lineNumber}
                    </span>
                  ) : null}
                  <AgentCodeLine
                    code={line.content}
                    tokens={tokens?.[index]}
                    className={cn(
                      "pr-4",
                      showLineNumbers ? "pl-1" : "pl-4",
                      wrapped ? "whitespace-pre-wrap break-words" : "whitespace-pre",
                    )}
                  />
                </span>
              );
            })}
          </code>
        </pre>
      </div>}
    </div>
  );
}
