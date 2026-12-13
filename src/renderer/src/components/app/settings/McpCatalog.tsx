import { useCallback, useId, useRef, useState } from 'react'
import { Button } from '@/components/motion/button'
import { CenterMorphModal, CenterMorphModalContent } from '@/components/motion/center-morph-modal'
import { Input } from '@/components/motion/input'
import { FadeScroll } from '@/components/app/FadeScroll'
import { useI18n } from '@/i18n'
import { useOpenWebLink } from '@/lib/browser/open-link'
import { FORM_INPUT_LABEL, FORM_PANEL_TITLE } from '@/lib/form-standard'
import { Brain, ExternalLink, Globe, Puzzle, Terminal } from '@/lib/icons'
import { buildMcpPreset, MCP_PRESET_CATEGORIES, MCP_PRESETS, type CatalogPreset, type McpPresetId } from '@/lib/mcp-presets'
import type { McpServerEntry } from '@/lib/mcp-config'
import { cn } from '@/lib/utils'
import Aws from '@lobehub/icons-static-svg/icons/aws-color.svg?url'
import Cloudflare from '@lobehub/icons-static-svg/icons/cloudflare-color.svg?url'
import Figma from '@lobehub/icons-static-svg/icons/figma-color.svg?url'
import Firecrawl from '@lobehub/icons-static-svg/icons/firecrawl-color.svg?url'
import Github from '@lobehub/icons-static-svg/icons/github.svg?url'
import HuggingFace from '@lobehub/icons-static-svg/icons/huggingface-color.svg?url'
import Microsoft from '@lobehub/icons-static-svg/icons/microsoft-color.svg?url'
import Notion from '@lobehub/icons-static-svg/icons/notion.svg?url'
import Vercel from '@lobehub/icons-static-svg/icons/vercel.svg?url'
import Atlassian from '@/assets/mcp/atlassian.svg?url'
import Chrome from '@/assets/mcp/googlechrome.svg?url'
import Context7 from '@/assets/mcp/context7.svg?url'
import Git from '@/assets/mcp/git.svg?url'
import Gitlab from '@/assets/mcp/gitlab.svg?url'
import Linear from '@/assets/mcp/linear.svg?url'
import Mongodb from '@/assets/mcp/mongodb.svg?url'
import Netlify from '@/assets/mcp/netlify.svg?url'
import Playwright from '@/assets/mcp/playwright.svg?url'
import Postgres from '@/assets/mcp/postgresql.svg?url'
import Resend from '@/assets/mcp/resend.svg?url'
import Sentry from '@/assets/mcp/sentry.svg?url'
import Slack from '@/assets/mcp/slack.svg?url'
import Sqlite from '@/assets/mcp/sqlite.svg?url'
import Stripe from '@/assets/mcp/stripe.svg?url'
import Supabase from '@/assets/mcp/supabase.svg?url'

const ARTWORK: Record<Exclude<McpPresetId, 'sequential-thinking'>, { src: string; tint?: string }> = {
  'aws-docs': { src: Aws },
  atlassian: { src: Atlassian, tint: 'text-[#0052cc] dark:text-[#579dff]' },
  'chrome-devtools': { src: Chrome, tint: 'text-[#4285f4]' },
  cloudflare: { src: Cloudflare },
  context7: { src: Context7 },
  figma: { src: Figma },
  firecrawl: { src: Firecrawl },
  git: { src: Git, tint: 'text-[#f05032]' },
  github: { src: Github, tint: 'text-foreground' },
  gitlab: { src: Gitlab, tint: 'text-[#e44422] dark:text-[#fc6d26]' },
  huggingface: { src: HuggingFace },
  linear: { src: Linear, tint: 'text-[#5e6ad2] dark:text-[#909aff]' },
  mongodb: { src: Mongodb, tint: 'text-[#138150] dark:text-[#5ac665]' },
  netlify: { src: Netlify, tint: 'text-[#007e83] dark:text-[#32e6e2]' },
  notion: { src: Notion, tint: 'text-foreground' },
  playwright: { src: Playwright },
  postgres: { src: Postgres, tint: 'text-[#336791] dark:text-[#80b6ef]' },
  resend: { src: Resend, tint: 'text-foreground' },
  sentry: { src: Sentry, tint: 'text-[#6846bd] dark:text-[#ae95ff]' },
  slack: { src: Slack, tint: 'text-[#73237a] dark:text-[#e193dc]' },
  sqlite: { src: Sqlite, tint: 'text-[#137eb4] dark:text-[#77c4ff]' },
  stripe: { src: Stripe, tint: 'text-[#635bff] dark:text-[#a095ff]' },
  supabase: { src: Supabase, tint: 'text-[#198455] dark:text-[#3ecf8e]' },
  vercel: { src: Vercel, tint: 'text-foreground' },
  workiq: { src: Microsoft }
}

export function McpServerIcon({ preset, transport }: { preset?: CatalogPreset; transport?: 'stdio' | 'http' | 'registered' }) {
  const id = preset?.id
  const artwork = id && id !== 'sequential-thinking' ? ARTWORK[id] : undefined
  const Fallback = id === 'sequential-thinking' ? Brain : transport === 'stdio' ? Terminal : transport === 'registered' ? Puzzle : Globe
  return (
    <span aria-hidden="true" data-mcp-brand={id} className="grid size-9 shrink-0 place-items-center rounded-control bg-muted/65 text-muted-foreground">
      {artwork?.tint ? (
        <span className={cn('size-5 bg-current', artwork.tint)} style={{ mask: `url("${artwork.src}") center / contain no-repeat` }} />
      ) : artwork ? <img src={artwork.src} alt="" className="size-5 object-contain" /> : <Fallback className="size-5" />}
    </span>
  )
}

export function useMcpPresetSearch() {
  const { t } = useI18n()
  return (preset: CatalogPreset, query: string) => [
    preset.id, preset.name, ...(preset.aliases ?? []), preset.vendor,
    t(`mcp.catalog.summary.${preset.id}`), t(`mcp.catalog.category.${preset.category}`), ...preset.tools
  ].some((value) => value.toLowerCase().includes(query))
}

export function McpCatalog({ query, configured, disabled, onSelect }: {
  query: string
  configured: ReadonlySet<McpPresetId>
  disabled: boolean
  onSelect: (preset: CatalogPreset, trigger: HTMLButtonElement) => void
}) {
  const { t } = useI18n()
  const matches = useMcpPresetSearch()
  const available = MCP_PRESETS.filter((preset) => !configured.has(preset.id) && matches(preset, query))
  return (
    <section aria-labelledby="mcp-catalog-title">
      <h3 id="mcp-catalog-title" className="mb-4 text-base font-semibold text-foreground">{t('mcp.catalog.title')}</h3>
      {available.length === 0 ? (
        <p className="rounded-card border border-border/70 px-4 py-6 text-sm text-muted-foreground">
          {t(query ? 'mcp.catalog.noMatches' : 'mcp.catalog.allConfigured')}
        </p>
      ) : (
        <div className="space-y-5">
          {MCP_PRESET_CATEGORIES.map((category) => {
            const entries = available.filter((preset) => preset.category === category)
            if (!entries.length) return null
            return (
              <section key={category}>
                <h4 className="mb-2 text-xs font-medium text-muted-foreground">{t(`mcp.catalog.category.${category}`)}</h4>
                <ul className="grid grid-cols-1 gap-2.5 @min-[31rem]:grid-cols-2 @min-[47rem]:grid-cols-3">
                  {entries.map((preset) => (
                    <li key={preset.id} data-mcp-preset={preset.id} className="flex min-w-0 flex-col gap-2 rounded-card border border-border/65 bg-card px-3.5 py-3">
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <McpServerIcon preset={preset} />
                          <span className="min-w-0 text-sm font-semibold leading-ui-tight text-foreground">{preset.name}</span>
                        </div>
                        <Button
                          variant={preset.connection.kind === 'documentation' ? 'ghost' : 'outline'}
                          size="sm"
                          aria-label={t('mcp.catalog.configureNamed', { name: preset.name })}
                          className="shrink-0 px-2.5"
                          disabled={disabled && preset.connection.kind !== 'documentation'}
                          onClick={(event) => onSelect(preset, event.currentTarget)}
                        >
                          {t('mcp.catalog.configure')}
                        </Button>
                      </div>
                      <p className="text-xs leading-ui text-muted-foreground">{t(`mcp.catalog.summary.${preset.id}`)}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </section>
  )
}

export function McpPresetDialog({ preset, canSignIn, signingIn, busy, error, onClose, onSave }: {
  preset: CatalogPreset
  canSignIn: boolean
  signingIn: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onSave: (entry: McpServerEntry) => void
}) {
  const { t } = useI18n()
  const openWebLink = useOpenWebLink()
  const formId = useId()
  const firstField = useRef<HTMLInputElement>(null)
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const [validation, setValidation] = useState<{ text: string; field?: string } | null>(null)
  const fields = preset.connection.kind === 'documentation' ? [] : preset.connection.fields ?? []
  const docsOnly = preset.connection.kind === 'documentation'
  const signIn = preset.connection.kind === 'oauth'
  const submitDisabled = busy || signingIn || (signIn && !canSignIn)
  const title = t('mcp.catalog.configureNamed', { name: preset.name })
  const onOpenChange = useCallback((open: boolean) => { if (!open) onClose() }, [onClose])

  const submit = () => {
    if (submitDisabled || docsOnly) return
    const result = buildMcpPreset(preset, inputs)
    if ('error' in result) {
      const id = result.field?.id
      setValidation({ text: t(result.error, { field: result.field ? t(result.field.label) : '' }), field: id })
      if (id) document.getElementById(`${formId}-${id}`)?.focus({ preventScroll: true })
      return
    }
    setValidation(null)
    onSave(result.entry)
  }

  return (
    <CenterMorphModal open onOpenChange={onOpenChange}>
      <CenterMorphModalContent ariaLabel={title} showCloseButton={false} initialFocusRef={firstField} dismissible={!busy} className="max-w-xl p-5">
        <form className="flex max-h-[calc(100dvh-6rem)] flex-col" onSubmit={(event) => { event.preventDefault(); submit() }} noValidate>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5"><McpServerIcon preset={preset} /><h2 className={FORM_PANEL_TITLE}>{preset.name}</h2></div>
            <Button variant="ghost" size="sm" onClick={() => void openWebLink(preset.docs)}>
              {t('mcp.catalog.documentation')}<ExternalLink className="size-3.5" />
            </Button>
          </div>
          <FadeScroll className="mt-3 min-h-0 overscroll-contain" contentClassName="space-y-4 p-1">
            <p className="text-sm leading-ui text-muted-foreground">{t(`mcp.catalog.summary.${preset.id}`)}</p>
            <div className="rounded-item bg-muted/55 px-3 py-2.5">
              <p className="text-xs font-medium text-foreground">{t('mcp.catalog.examples')}</p>
              <p className="mt-1 break-words font-mono text-micro leading-ui text-muted-foreground">{preset.tools.join(' · ')}</p>
            </div>
            {preset.setupHint ? (
              <p className="break-words text-xs leading-ui text-muted-foreground">{t(preset.setupHint)}</p>
            ) : null}
            {fields.length > 0 ? (
              <div data-form-items className="grid gap-5 sm:grid-cols-2">
                {fields.map((field, index) => (
                  <div key={field.id} className={cn((fields.length === 1 || field.id === 'callbackUrl') && 'sm:col-span-2')}>
                    <Input
                      ref={index === 0 ? firstField : undefined}
                      id={`${formId}-${field.id}`}
                      label={t(field.label)}
                      type={field.secret ? 'password' : 'text'}
                      value={inputs[field.id] ?? field.initial ?? ''}
                      placeholder={field.placeholder}
                      required={!field.optional}
                      disabled={busy || signingIn}
                      spellCheck={false}
                      autoComplete="off"
                      classNames={FORM_INPUT_LABEL}
                      aria-describedby={field.help ? `${formId}-${field.id}-help` : undefined}
                      error={validation?.field === field.id ? validation.text : undefined}
                      onChange={(value) => { setValidation(null); setInputs((prev) => ({ ...prev, [field.id]: value })) }}
                    />
                    {field.help ? <p id={`${formId}-${field.id}-help`} className="mt-1.5 text-xs leading-ui-tight text-muted-foreground">{t(field.help)}</p> : null}
                  </div>
                ))}
              </div>
            ) : null}
            {docsOnly || signIn ? (
              <p role={signingIn ? 'status' : undefined} className="text-xs leading-ui text-muted-foreground">
                {t(docsOnly ? 'mcp.catalog.docsOnly' : signingIn ? 'mcp.catalog.oauthWaiting' : 'mcp.catalog.oauthHint')}
              </p>
            ) : null}
            {error || (validation && !validation.field) ? <p role="alert" className="break-words text-xs text-destructive">{error ?? validation?.text}</p> : null}
          </FadeScroll>
          <div className="mt-4 flex justify-end gap-2 border-t border-border/60 pt-3">
            <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>{t(docsOnly ? 'common.close' : 'common.cancel')}</Button>
            {docsOnly ? null : (
              <Button type="submit" variant="primary" size="sm" disabled={submitDisabled} className="bg-primary/10 hover:bg-primary/15">
                {t(busy ? 'common.saving' : signIn ? 'mcp.login.action' : 'mcp.add')}
              </Button>
            )}
          </div>
        </form>
      </CenterMorphModalContent>
    </CenterMorphModal>
  )
}
