import type { MessageKey } from '@/i18n/locales/en'
import type { RoomAuthor } from '../../../shared/rooms'

export function roomDisplayName({ name, namePresetId }: Pick<RoomAuthor, 'name' | 'namePresetId'>,
  t: (key: MessageKey) => string): string {
  return namePresetId ? t(`bots.market.${namePresetId}.name`) : name
}
