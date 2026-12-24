import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { Input } from '@/components/motion/input'
import { Combobox, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from '@/components/motion/combobox'
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from '@/components/motion/popover-morph'
import { GitFork, ChevronDown, Plus } from '@/lib/icons'
import { FORM_INPUT_LABEL } from '@/lib/form-standard'
import { COMBOBOX_INPUT_FRAME, PANE_PICKER_ROW } from '@/lib/input-style'
import { useI18n } from '@/i18n'
import { useToast } from '../ToastProvider'
import type { GitState, GitStore } from '@/state/git-store'

/** Search and select in one anchored surface; writes retain main's admission checks. */
export function GitBranchPicker({ state, store, disabled }: { state: GitState; store: GitStore; disabled: boolean }) {
  const { t } = useI18n(), [open, setOpen] = useState(false)
  const toast = useToast()
  const [creating, setCreating] = useState(false), [name, setName] = useState(''), [pending, setPending] = useState(false)
  const search = useRef<HTMLInputElement>(null), branchInput = useRef<HTMLInputElement>(null)
  const createVersion = useRef(0)
  const repo = state.repository!
  const openChange = useCallback((next: boolean) => {
    if (next && store.getState().busy) return
    setOpen(next)
    if (next) void store.loadBranches()
  }, [store])
  useEffect(() => { ++createVersion.current; setOpen(false); setCreating(false); setName(''); setPending(false) }, [state.cwd])
  useEffect(() => { if (disabled && !pending) setOpen(false) }, [disabled, pending])
  useEffect(() => { if (creating) branchInput.current?.focus({ preventScroll: true }) }, [creating])
  const cancelCreate = () => { if (pending) return; setCreating(false); setName(''); store.dismissError(); search.current?.focus({ preventScroll: true }) }
  const create = async () => {
    if (disabled || pending || !name.trim()) return
    const version = ++createVersion.current
    setPending(true)
    const created = await store.execute('branch', { branch: name.trim() })
    if (version !== createVersion.current) return
    setPending(false)
    if (created) { setOpen(false); setCreating(false); setName('') }
    else branchInput.current?.focus({ preventScroll: true })
  }
  const select = (branch: string) => {
    if (disabled || !state.branches.some(item => item.name === branch && !item.current && !item.worktree && item.name !== repo.branch)) return
    setOpen(false)
    void store.execute('switch', { branch }, result => {
      if (!result.ok) {
        toast.error({
          title: <span className="block whitespace-normal">{t(`git.error.${result.code}`)}</span>,
          description: result.detail
        })
      } else if (result.value.output) {
        toast.success({ title: t('git.done') })
      }
    })
  }
  return <MorphPopover open={open} onOpenChange={openChange} className="min-w-10 max-w-full">
    <MorphPopoverTrigger>
      <Button variant="ghost" size="sm" className="app-picker-trigger app-picker-hover-frame w-full min-w-0 max-w-full justify-start gap-1 px-1.5 text-xs @max-[20rem]/sidebar-pane:px-1" aria-label={t('git.switchBranch')} title={open ? undefined : repo.branch ?? t('git.detached')} disabled={disabled || !repo.head}><GitFork aria-hidden className="size-3.5 shrink-0 @max-[20rem]/sidebar-pane:hidden" /><span className="min-w-0 truncate">{repo.branch ?? t('git.detached')}</span><ChevronDown aria-hidden className="size-3 shrink-0 text-muted-foreground" /></Button>
    </MorphPopoverTrigger>
    <MorphPopoverContent side="bottom" align="start" matchTriggerWidth className="min-w-60">
      <div data-git-branches className="@container/branches">
        <Combobox open value={repo.branch ?? ''} onValueChange={select}>
          <ComboboxInput
            ref={search}
            aria-label={t('git.searchBranches')}
            placeholder={t('git.searchBranches')}
            wrapperClassName={`${COMBOBOX_INPUT_FRAME} mx-1.5 mt-1.5`}
          />
          <ComboboxList ariaLabel={t('git.branchName')} className="max-h-[min(16rem,50vh)]">
            {state.branches.map(item => <ComboboxItem key={item.name} value={item.name} textValue={item.name} className={PANE_PICKER_ROW} disabled={disabled || item.current || item.name === repo.branch || !!item.worktree}>
              <span className="flex min-w-0 items-center gap-2"><span className="min-w-0 flex-1 truncate" title={item.name}>{item.name}</span>{item.current || item.name === repo.branch ? <span className="sr-only @min-[180px]/branches:not-sr-only shrink-0 text-xs text-muted-foreground">{t('git.currentBranch')}</span> : item.worktree ? <span className="sr-only @min-[180px]/branches:not-sr-only shrink-0 text-xs text-muted-foreground">{t('git.otherWorktree')}</span> : null}</span>
            </ComboboxItem>)}
            {state.branches.length || !state.branchesLoading ? <ComboboxEmpty className="py-4">{t('git.noMatchingBranches')}</ComboboxEmpty> : null}
          </ComboboxList>
          <div role="group" aria-label={t('git.createBranch')} className="border-t app-divider p-1.5">
            {creating ? <form data-git-create-branch className="space-y-2 p-1.5" onSubmit={event => { event.preventDefault(); void create() }}>
              <Input ref={branchInput} label={t('git.branchName')} aria-label={t('git.branchName')} classNames={{ ...FORM_INPUT_LABEL, label: `${FORM_INPUT_LABEL.label} text-xs` }} value={name} onChange={value => { setName(value); if (state.actionError) store.dismissError() }} disabled={pending} spellCheck={false} autoComplete="off" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelCreate() } }} />
              <p className="text-xs text-muted-foreground">{t('git.createBranchHint')}</p>
              {state.actionError ? <p role="alert" className="text-xs text-error-text">{t(`git.error.${state.actionError.code}`)}</p> : null}
              <div className="flex flex-wrap justify-end gap-2 [&>button]:max-w-full [&>button]:px-1.5"><Button type="button" variant="ghost" size="sm" className="h-7 text-xs" disabled={pending} onClick={cancelCreate}>{t('common.cancel')}</Button><Button type="submit" data-git-create-confirm size="sm" className="h-7 text-xs" disabled={disabled || pending || !name.trim()}><span className="truncate">{t(pending ? 'git.working' : 'git.createBranch')}</span></Button></div>
            </form> : <Button variant="ghost" size="sm" className={`h-auto w-full justify-start gap-2 ${PANE_PICKER_ROW}`} disabled={disabled || !repo.head} onClick={() => { store.dismissError(); setCreating(true) }}><Plus aria-hidden className="size-3.5 shrink-0" /><span className="truncate">{t('git.createBranch')}</span></Button>}
          </div>
        </Combobox>
      </div>
    </MorphPopoverContent>
  </MorphPopover>
}
