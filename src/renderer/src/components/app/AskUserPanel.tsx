import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/motion/button'
import { Checkbox } from '@/components/motion/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/motion/radio'
import { Tabs, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { Check, ChevronsDownUp, ChevronsUpDown, CircleHelp, Clock, X } from '@/lib/icons'
import { EASE_OUT_CSS } from '@/lib/ease'
import { useReduceMotion, useSystemReducedMotion } from '@/lib/reduce-motion'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'
import { askUserAnswerText } from '../../../../shared/ask-user'
import type { AskUserAnswer, AskUserToolDetails, PendingAskUserDTO } from '../../../../shared/ask-user'

/** A single-select pick switches to the next question after this beat; the last
 * question never auto-submits — submission belongs to an explicit confirm. */
const AUTO_ADVANCE_MS = 480
const QUESTION_RESIZE_MS = 140
const QUESTION_FADE_MS = 90

// Match the beUI selection frame to the first line of a wrapping label.
const OPTION_CONTROL_CLASS = 'items-start gap-2 px-2 py-1 [&>button]:mt-[calc((var(--app-line-ui)-0.875rem)/2)] [&>span]:wrap-anywhere [&>span]:leading-ui'
const OPTION_ROW_CLASS = 'rounded-control hover:bg-muted/60 data-[selected=true]:bg-primary/10 data-[selected=true]:hover:bg-primary/15'
// The free-text choice is a row like every other option, so its control keeps
// the same inset and splits the option gap around the text column: the field
// starts exactly where the option labels start.
const CUSTOM_CONTROL_CLASS = 'shrink-0 self-stretch pl-2 pr-2'
const CUSTOM_OPTION_VALUE = 'custom'

type AnswerDraft = {
  selected: number[]
  customSelected: boolean
  customText: string
}
const EMPTY_ANSWER: AnswerDraft = { selected: [], customSelected: false, customText: '' }

function hasDraftAnswer(draft: AnswerDraft = EMPTY_ANSWER): boolean {
  return draft.selected.length > 0 || (draft.customSelected && Boolean(draft.customText.trim()))
}

/**
 * Seconds until main closes this question itself; null while no countdown runs
 * (no deadline configured, or the user has engaged and cancelled it for good).
 * The deadline lives in main — the panel only reads it down.
 */
function useCountdown(request: PendingAskUserDTO, engagedLocally: boolean): number | null {
  const active = (request.timeoutMs ?? 0) > 0 && request.engaged !== true && !engagedLocally
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active, request.requestId])
  if (!active) return null
  return Math.max(0, Math.ceil((request.createdAt + (request.timeoutMs ?? 0) - now) / 1000))
}

/** `45s` / `2:05` — compact enough for the panel's own chrome row. */
function formatCountdown(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const rest = seconds % 60
  return `${Math.floor(seconds / 60)}:${String(rest).padStart(2, '0')}`
}

export type AskUserRespondPayload = { answers: AskUserAnswer[] } | { cancelled: true }

/**
 * The ask_user_question panel: one question set at a time, asked by a running
 * turn (or a subagent child in its parent's chat), answered here.
 *
 * Behaviour ported from pi-web's AskUserPanel onto beUI controls: one question
 * visible at a time with tabs for jumping between them, radios
 * auto-advance, checkboxes (multiSelect) wait for an explicit submit, every
 * question offers a free-text answer, and both Skip/Esc and the close button
 * dismiss the whole set without an error — the model is told the user did not
 * answer and continues on stated assumptions. A collapse button folds the
 * panel to a one-line row without settling anything, so the question can be
 * parked out of the way and reopened at any time.
 *
 * Every settle also lands in a LOCAL state (sent / cancelled), so the panel
 * shows what happened even if the IPC round trip never comes back — the panel
 * only unmounts when main republishes the pending list.
 */
export function AskUserPanel({
  request,
  onEngage,
  onRespond
}: {
  request: PendingAskUserDTO
  /**
   * The user did something real (picked, typed, navigated, expanded). Main ends
   * the auto-settle countdown on the first one and never restarts it —
   * collapsing deliberately does not report here.
   */
  onEngage: (requestId: string) => void
  onRespond: (requestId: string, payload: AskUserRespondPayload) => void
}) {
  const { t } = useI18n()
  const questions = request.questions
  const [qi, setQi] = useState(0)
  const [answers, setAnswers] = useState<Record<number, AnswerDraft>>({})
  /** Local settle feedback: null while the question is still open. */
  const [settled, setSettled] = useState<'sent' | 'cancelled' | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  /** Local copy of "the user engaged": hides the countdown before main republishes. */
  const [engagedLocally, setEngagedLocally] = useState(false)
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const optionBaseId = useId()
  const customInputId = `${optionBaseId}-${qi}-custom`
  const cancelAdvance = useCallback(() => {
    if (advanceTimer.current === null) return
    clearTimeout(advanceTimer.current)
    advanceTimer.current = null
  }, [])
  // A different question set in the same mount position starts from scratch:
  // main can publish set B before the renderer has processed set A's settle,
  // and a stale `settled`/`qi` would render the new set as already answered.
  const [activeId, setActiveId] = useState(request.requestId)
  if (activeId !== request.requestId) {
    setActiveId(request.requestId)
    setQi(0)
    setAnswers({})
    setSettled(null)
    setCollapsed(false)
    setEngagedLocally(false)
  }

  const countdown = useCountdown(request, engagedLocally)

  const question = questions[qi] ?? questions[0]!
  const multiSelect = question.multiSelect === true
  const last = qi === questions.length - 1
  const draft = answers[qi] ?? EMPTY_ANSWER
  const hasAnswer = hasDraftAnswer(draft)

  useEffect(() => cancelAdvance, [cancelAdvance, request.requestId])

  // Esc = dismiss the questions, Enter = advance/submit. Capture-phase on
  // window so the panel owns the keys before the composer's Esc-to-stop; a
  // focused text input keeps the input's own semantics (pi-web's split).
  const settledRef = useRef(false)
  settledRef.current = settled !== null
  const advanceRef = useRef<() => void>(() => {})
  advanceRef.current = () => {
    if (hasAnswer) advance()
  }
  const skipRef = useRef<() => void>(() => {})
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (settledRef.current) return
      const target = event.target as HTMLElement | null
      const inTextInput = target !== null
        && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (event.key === 'Escape' && !inTextInput) {
        event.preventDefault()
        event.stopPropagation()
        skipRef.current()
      }
      // A focused button keeps its own Enter activation (Skip / Continue /
      // option rows each carry their own meaning).
      if (event.key === 'Enter' && !inTextInput && target?.tagName !== 'BUTTON') {
        event.preventDefault()
        advanceRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
    // The refs above are refreshed every render, so one registration per
    // request is enough to always run the current handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.requestId])

  const goTo = (next: number) => {
    engage()
    cancelAdvance()
    setQi(Math.min(Math.max(next, 0), questions.length - 1))
  }

  const answerPayload = (): AskUserAnswer[] =>
    questions.map((question, index) => {
      const answer = answers[index] ?? EMPTY_ANSWER
      const customText = answer.customSelected ? answer.customText.trim() : ''
      return {
        question: question.question,
        selected: answer.selected
          .map((optionIndex) => question.options[optionIndex]?.label)
          .filter((label): label is string => Boolean(label)),
        ...(customText ? { custom: customText } : {})
      }
    })

  const send = () => {
    cancelAdvance()
    setSettled('sent')
    onRespond(request.requestId, { answers: answerPayload() })
  }

  /** Report the first real interaction once; later ones are already covered. */
  const engage = () => {
    if (engagedLocally) return
    setEngagedLocally(true)
    onEngage(request.requestId)
  }

  const advance = () => {
    if (last) send()
    else goTo(qi + 1)
  }

  /** Skip / Esc / close: settle the model's call as a dismissal and say so. */
  const skip = () => {
    cancelAdvance()
    setSettled('cancelled')
    onRespond(request.requestId, { cancelled: true })
  }
  skipRef.current = skip

  const toggleOption = (index: number) => {
    engage()
    setAnswers((current) => {
      const previous = current[qi] ?? EMPTY_ANSWER
      const selected = !multiSelect
        ? [index]
        : previous.selected.includes(index)
          ? previous.selected.filter((item) => item !== index)
          : [...previous.selected, index]
      return { ...current, [qi]: { ...previous, selected, customSelected: multiSelect && previous.customSelected } }
    })
    if (!multiSelect && !last) {
      cancelAdvance()
      advanceTimer.current = setTimeout(() => {
        advanceTimer.current = null
        setQi((current) => Math.min(questions.length - 1, current + 1))
      }, AUTO_ADVANCE_MS)
    }
  }

  const updateCustom = (customSelected: boolean, customText?: string) => {
    engage()
    cancelAdvance()
    setAnswers((current) => {
      const previous = current[qi] ?? EMPTY_ANSWER
      return {
        ...current,
        [qi]: {
          selected: multiSelect ? previous.selected : [],
          customSelected,
          customText: customText ?? previous.customText
        }
      }
    })
  }

  const selectCustom = (checked: boolean) => {
    updateCustom(checked)
    if (checked) document.getElementById(customInputId)?.focus({ preventScroll: true })
  }

  const stateAttr = settled ?? (collapsed ? 'collapsed' : 'open')

  // Settled locally: a quiet chip in the panel's own place, kept until main's
  // republished pending list unmounts the panel.
  if (settled === 'sent' || settled === 'cancelled') {
    const sent = settled === 'sent'
    return (
      <div className="chat-gutter pb-2" data-ask-user={request.requestId} data-ask-user-state={stateAttr}>
        <div className="chat-column">
          <span
            role="status"
            data-ask-user-action="settled"
            className={
              sent
                ? 'inline-flex items-center gap-1.5 rounded-control bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400'
                : 'inline-flex items-center gap-1.5 rounded-control bg-muted px-2.5 py-1.5 text-xs font-semibold text-muted-foreground'
            }
          >
            {sent ? <Check aria-hidden="true" className="size-3.5" /> : <X aria-hidden="true" className="size-3.5" />}
            {sent ? t('askUser.sentMessage') : t('askUser.skippedMessage')}
          </span>
        </div>
      </div>
    )
  }

  const multipleQuestions = questions.length > 1
  const sourceLabel = request.source?.kind === 'subagent'
    ? request.source.profile
      ? t('askUser.sourceSubagentNamed', { profile: request.source.profile })
      : t('askUser.sourceSubagent')
    : t('askUser.kicker')
  const headerLabel = collapsed ? question.question : sourceLabel
  const toggleLabel = t(collapsed ? 'askUser.expand' : 'askUser.collapse')
  const optionTransition = multiSelect ? 'transition-colors' : undefined
  const options = question.options.map((option, index) => {
    const controlId = `${optionBaseId}-${qi}-${index}`
    const picked = draft.selected.includes(index)
    return (
      <OptionRow key={controlId} index={index} description={option.description} controlId={controlId} picked={picked} className={optionTransition}>
        {multiSelect ? (
          <Checkbox
            id={controlId}
            checked={picked}
            onCheckedChange={() => toggleOption(index)}
            label={option.label}
            aria-label={option.label}
            className={OPTION_CONTROL_CLASS}
          />
        ) : (
          <RadioGroupItem id={controlId} value={String(index)} label={option.label} className={OPTION_CONTROL_CLASS} animateSelection={false} />
        )}
      </OptionRow>
    )
  })
  const customLabel = t('askUser.customPlaceholder')
  const choices = (
    <>
      {options}
      <div
        data-ask-user-custom=""
        data-selected={draft.customSelected}
        className={cn('flex min-w-0 items-center pr-2', OPTION_ROW_CLASS, optionTransition)}
      >
        {multiSelect ? (
          <Checkbox
            checked={draft.customSelected}
            onCheckedChange={selectCustom}
            aria-label={customLabel}
            className={CUSTOM_CONTROL_CLASS}
          />
        ) : (
          <RadioGroupItem
            value={CUSTOM_OPTION_VALUE}
            label={customLabel}
            className={cn(CUSTOM_CONTROL_CLASS, '[&>span]:sr-only')}
            animateSelection={false}
          />
        )}
        <input
          id={customInputId}
          value={draft.customText}
          // local patch (pi-app): taking the caret chooses this option. The row
          // checks itself before the first character lands, so the list never
          // shows a caret sitting in an answer that is not picked.
          onFocus={() => {
            cancelAdvance()
            if (!draft.customSelected) updateCustom(true)
          }}
          onChange={(event) => updateCustom(true, event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229 && hasAnswer) {
              event.preventDefault()
              advance()
            }
          }}
          placeholder={customLabel}
          aria-label={customLabel}
          // local patch (pi-app): the option row IS this field's frame. A framed
          // input inside the highlighted row drew a second, nearly coincident
          // rounded rectangle — its border lines met the row's own edges on
          // hover and selection. The row supplies the single frame (fill on
          // hover, primary tint when picked); the field only supplies text, on
          // the option text column and on the option row's line box. The
          // placeholder keeps the muted tone of a secondary label — it is an
          // option at rest, and only the caret and the hover fill say it edits.
          // py-1.5 rather than the options' py-1: the row is the only one you
          // type into, so it carries a little more room than a one-line option.
          className={cn(
            'block min-w-0 flex-1 bg-transparent py-1.5 pr-1 text-sm leading-ui text-foreground caret-foreground outline-none placeholder:text-muted-foreground',
            !draft.customSelected && 'text-muted-foreground'
          )}
        />
      </div>
    </>
  )

  return (
    <div className="chat-gutter pb-2" data-ask-user={request.requestId} data-ask-user-state={stateAttr}>
      <div className="chat-column">
        <div className={cn('rounded-card border border-border bg-card px-3.5', collapsed ? 'py-1' : 'pt-1.5 pb-2.5')}>
          <div className="flex min-w-0 items-center gap-2">
            <CircleHelp aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <span
              data-ask-user-heading=""
              className={cn('min-w-0 flex-1 truncate', collapsed ? 'text-sm font-medium text-foreground' : 'text-xs text-muted-foreground')}
              title={headerLabel}
            >
              {headerLabel}
            </span>
            {collapsed && multipleQuestions ? (
              <span className="shrink-0 text-caption tabular-nums text-muted-foreground">{qi + 1} / {questions.length}</span>
            ) : null}
            {!collapsed && countdown !== null ? (
              <span
                data-ask-user-countdown={countdown}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-caption tabular-nums text-muted-foreground"
              >
                <Clock aria-hidden="true" className="size-3 shrink-0" />
                {t('askUser.countdown', { time: formatCountdown(countdown) })}
              </span>
            ) : null}
            {/* The header actions use the titlebar's icon-button rhythm: 32px
                ghost frames one 4px gap apart, with the same muted → foreground
                hover. The extra leading margin keeps the countdown text a
                button-inset away from the first frame. */}
            <div className="ml-1 flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                data-ask-user-action={collapsed ? 'expand' : 'collapse'}
                aria-label={toggleLabel}
                aria-expanded={!collapsed}
                title={toggleLabel}
                onClick={() => {
                  if (collapsed) engage()
                  setCollapsed(!collapsed)
                }}
              >
                {collapsed ? <ChevronsUpDown aria-hidden="true" className="size-4" /> : <ChevronsDownUp aria-hidden="true" className="size-4" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                data-ask-user-action="close"
                aria-label={t('askUser.close')}
                title={t('askUser.close')}
                onClick={skip}
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </div>

          {!collapsed ? (
            <>
              <AskUserQuestionBody key={request.requestId} questionIndex={qi}>
                <p className="wrap-anywhere text-sm font-semibold leading-ui-loose text-foreground">{question.question}</p>
                {multiSelect ? (
                  <div role="group" aria-label={question.question} className="flex flex-col gap-0.5">{choices}</div>
                ) : (
                  <RadioGroup
                    aria-label={question.question}
                    value={draft.customSelected ? CUSTOM_OPTION_VALUE : draft.selected[0]?.toString() ?? ''}
                    onValueChange={(value) => value === CUSTOM_OPTION_VALUE ? selectCustom(true) : toggleOption(Number(value))}
                    className="gap-0.5"
                  >
                    {choices}
                  </RadioGroup>
                )}
              </AskUserQuestionBody>

              <div className="mt-2 flex min-w-0 items-center gap-2">
                {multipleQuestions ? (
                  <Tabs value={String(qi)} onValueChange={(value) => goTo(Number(value))} variant="underline" className="min-w-0">
                    <TabsList className="flex min-w-0 gap-0.5 border-b-0">
                      {questions.map((item, index) => {
                        const active = index === qi
                        const label = t('askUser.questionTab', { number: index + 1, title: item.header ?? item.question })
                        const answered = hasDraftAnswer(answers[index])
                        return (
                          <TabsTrigger
                            key={index}
                            value={String(index)}
                            data-ask-user-tab={index}
                            aria-label={answered ? `${label} · ${t('askUser.answered')}` : label}
                            tabIndex={active ? 0 : -1}
                            title={label}
                            onKeyDown={(event) => {
                              if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
                              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                              event.preventDefault()
                              const offset = event.key === 'ArrowLeft' ? -1 : 1
                              const next = (index + offset + questions.length) % questions.length
                              const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                              tabs?.[next]?.focus({ preventScroll: true })
                              goTo(next)
                            }}
                            className={cn(
                              'h-7 min-h-0 min-w-0 gap-1 whitespace-nowrap px-2 text-caption focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ring',
                              !active && 'shrink-0'
                            )}
                          >
                            <span className="shrink-0 tabular-nums">{index + 1}</span>
                            {active && item.header ? <span className="min-w-0 truncate">{item.header}</span> : null}
                            {answered ? <Check aria-hidden="true" className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" /> : null}
                          </TabsTrigger>
                        )
                      })}
                    </TabsList>
                  </Tabs>
                ) : null}
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  <Button variant="ghost" size="sm" className="h-7 px-2.5" data-ask-user-action="skip" onClick={skip}>
                    {t('askUser.skip')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="h-7 bg-primary/10 hover:bg-primary/15 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
                    data-ask-user-action="submit"
                    disabled={!hasAnswer}
                    onClick={advance}
                  >
                    {last ? t('askUser.send') : t('askUser.continue')}
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function AskUserQuestionBody({ questionIndex, children }: { questionIndex: number; children: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const previousLayout = useRef<{ questionIndex: number; height: number }>(null)
  const appReduced = useReduceMotion()
  const systemReduced = useSystemReducedMotion()
  const reduceMotion = appReduced || systemReduced

  useLayoutEffect(() => {
    const viewport = viewportRef.current!
    const content = contentRef.current!
    const previous = previousLayout.current
    let targetHeight = content.getBoundingClientRect().height
    let resizeAnimation: Animation | undefined
    let fadeAnimation: Animation | undefined

    const rememberHeight = (height: number) => {
      previousLayout.current = { questionIndex, height }
    }

    function reveal() {
      viewport.style.overflow = ''
      content.style.opacity = ''
      content.inert = false
      fadeAnimation = content.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: QUESTION_FADE_MS,
        easing: EASE_OUT_CSS,
        fill: 'backwards'
      })
    }

    function resize(fromHeight: number) {
      resizeAnimation?.cancel()
      resizeAnimation = undefined
      if (Math.abs(fromHeight - targetHeight) < 0.5) {
        reveal()
        return
      }

      // Resize the flow box while the new text is invisible and laid out at its
      // natural size. Revealing it never applies a layout transform to text.
      content.style.opacity = '0'
      content.inert = true
      viewport.style.overflow = 'clip'
      const animation = viewport.animate(
        [{ height: `${fromHeight}px` }, { height: `${targetHeight}px` }],
        { duration: QUESTION_RESIZE_MS, easing: EASE_OUT_CSS, fill: 'both' }
      )
      resizeAnimation = animation
      animation.onfinish = () => {
        if (resizeAnimation !== animation) return
        measure()
        if (resizeAnimation !== animation) return
        animation.cancel()
        resizeAnimation = undefined
        reveal()
      }
    }

    function measure() {
      const height = content.getBoundingClientRect().height
      if (height === targetHeight) return
      targetHeight = height
      rememberHeight(height)
      // Width or font changes can give the incoming question a new height.
      if (resizeAnimation) resize(viewport.getBoundingClientRect().height)
    }

    rememberHeight(targetHeight)
    if (previous && previous.questionIndex !== questionIndex && !reduceMotion) resize(previous.height)
    const observer = new ResizeObserver(measure)
    observer.observe(content)

    return () => {
      observer.disconnect()
      if (resizeAnimation) {
        // A rapid tab switch starts from the height currently on screen.
        rememberHeight(viewport.getBoundingClientRect().height)
        resizeAnimation.cancel()
        resizeAnimation = undefined
      }
      fadeAnimation?.cancel()
      viewport.style.overflow = ''
      content.style.opacity = ''
      content.inert = false
    }
  }, [questionIndex, reduceMotion])

  return (
    <div ref={viewportRef} className="mt-1">
      <div key={questionIndex} ref={contentRef} className="flex flex-col gap-1.5" data-ask-user-question="">
        {children}
      </div>
    </div>
  )
}

/**
 * The Q&A itself: every question the tool asked with the answer that settled
 * it. Shared by the record panel's card and the transcript's ask row — the row
 * shows the pairs alone, so it stays a step row's body rather than a second
 * copy of the record card. A pending receipt has no answers yet, so it lists
 * the questions without answer lines rather than claiming the user skipped
 * something they never saw.
 */
export function AskUserAnswers({ details }: { details: AskUserToolDetails }) {
  const { t } = useI18n()
  const pending = details.status === 'pending'
  return (
    <div className="flex flex-col gap-2.5" data-ask-user-answers="">
      {details.questions.map((question, index) => {
        if (pending) {
          return (
            <span key={`${index}:${question.question}`} className="text-sm leading-ui-loose text-muted-foreground">
              {index + 1}. {question.question}
            </span>
          )
        }
        const text = askUserAnswerText(details.answers?.[index])
        return (
          <div key={`${index}:${question.question}`} className="flex flex-col gap-0.5">
            <span className="text-sm font-medium leading-ui-loose text-foreground">
              {index + 1}. {question.question}
            </span>
            {text !== null ? (
              <span className="flex items-start gap-1.5 pl-1">
                <Check aria-hidden="true" className="mt-1 size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="text-sm leading-ui-loose text-muted-foreground">{text}</span>
              </span>
            ) : (
              <span className="pl-1 text-sm italic leading-ui-loose text-muted-foreground/80">
                {t('askUser.noAnswer')}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * The record panel's Q&A card: a heading and the question/answer pairs.
 */
export function AskUserResultCard({ details }: { details: AskUserToolDetails }) {
  const { t } = useI18n()
  const pending = details.status === 'pending'
  /** Receipt (async dispatch), timeout, dismissal, or nothing when answered. */
  const statusLabel = pending
    ? t('askUser.asyncPending')
    : details.reason === 'timeout'
      ? t('askUser.timedOut')
      : details.status === 'cancelled'
        ? t('askUser.cancelled')
        : null
  return (
    <div
      className="flex min-w-0 flex-col gap-2 py-1"
      data-ask-user-result={details.status}
      data-ask-user-reason={details.reason ?? (pending ? 'pending' : 'answered')}
    >
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-foreground">{t('askUser.resultTitle')}</span>
        {details.mode === 'async' ? (
          <span className="rounded-control border border-border px-1.5 py-0.5 text-caption font-semibold text-muted-foreground">
            {t('askUser.asyncBadge')}
          </span>
        ) : null}
        {statusLabel ? (
          <span
            data-ask-user-status={pending ? 'pending' : details.reason ?? 'dismissed'}
            className="rounded-control bg-muted px-1.5 py-0.5 text-caption font-semibold text-muted-foreground"
          >
            {statusLabel}
          </span>
        ) : null}
      </div>
      <AskUserAnswers details={details} />
    </div>
  )
}

/**
 * An option's clickable footprint: the beUI control plus, when the option has
 * a description, a second `<label htmlFor>` row pointing at the same control —
 * valid HTML (one control, several labels) that keeps the explanation inside
 * the click target without rebuilding the control's own chrome.
 *
 * The wrapper is a flex COLUMN, never a bare block: the vendored control's
 * label is an `inline-flex` whose baseline moves when its mark appears (the
 * mark becomes the flex container's baseline source), and inside a block that
 * baseline feeds the parent's line box — so a selected option's row grew by
 * ~4px and every row below it shifted. A flex item has no line box to
 * perturb, so the row is exactly the control's own height in both states.
 */
function OptionRow({
  index,
  description,
  controlId,
  picked,
  className,
  children
}: {
  index: number
  description?: string
  controlId: string
  picked: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('flex flex-col', OPTION_ROW_CLASS, className)} data-ask-user-option={index} data-selected={picked}>
      {children}
      {description ? (
        <label htmlFor={controlId} className="cursor-pointer px-2 pb-1 pl-7.5 text-xs leading-snug wrap-anywhere text-muted-foreground select-none">
          {description}
        </label>
      ) : null}
    </div>
  )
}
