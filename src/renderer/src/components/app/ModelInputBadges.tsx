import { useI18n } from '@/i18n'
import type { MessageKey } from '@/i18n/locales/en'
import { cn } from '@/lib/utils'

/**
 * The SDK's `Model.input` values the app can render. A kind nobody mapped yet
 * is dropped instead of shown as an unlabelled name.
 */
const INPUT_KINDS: Record<string, MessageKey> = {
  text: 'model.inputText',
  image: 'model.inputImage'
}

/** Display order, so every row reads text → image whichever way the model
 * declares them. */
const INPUT_ORDER = ['text', 'image']

/** The translated input kinds in display order; empty when none are known. */
export function modelInputLabelKeys(input?: string[]): MessageKey[] {
  return INPUT_ORDER.filter(kind => input?.includes(kind)).map(kind => INPUT_KINDS[kind])
}

interface ModelInputBadgesProps {
  /** `ModelDTO.input` (e.g. `['text','image']`). */
  input?: string[]
  className?: string
  textClassName?: string
}

/**
 * What a model accepts as input, as plain metadata text ("text, image"). Lives
 * in a model row's metadata beside the reasoning and context information.
 */
export function ModelInputBadges({ input, className, textClassName = 'text-micro' }: ModelInputBadgesProps) {
  const { t } = useI18n()
  const labelKeys = modelInputLabelKeys(input)
  if (labelKeys.length === 0) return null
  return (
    <span role="group" aria-label={t('model.inputsAria')}
      className={cn('shrink-0 whitespace-nowrap', textClassName, className)}>
      {labelKeys.map(key => t(key)).join(t('model.inputSeparator'))}
    </span>
  )
}
