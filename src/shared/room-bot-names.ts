import type { RoomBotPresetId } from './rooms'

/** Also used to recognize the default labels stored by older installations. */
export const ROOM_BOT_PRESET_NAMES: Record<'en' | 'zh-CN' | 'zh-TW', Record<RoomBotPresetId, string>> = {
  en: {
    coordinator: 'Coordinator',
    reviewer: 'Reviewer',
    qa: 'QA Analyst',
    'code-guide': 'Code Guide',
    docs: 'Documentation Writer',
    contrarian: 'Challenger'
  },
  'zh-CN': {
    coordinator: '统筹者',
    reviewer: '审查者',
    qa: '测试员',
    'code-guide': '代码向导',
    docs: '文档作者',
    contrarian: '质疑者'
  },
  'zh-TW': {
    coordinator: '統籌者',
    reviewer: '審查者',
    qa: '測試員',
    'code-guide': '程式碼導覽員',
    docs: '文件作者',
    contrarian: '質疑者'
  }
}

export function matchesPresetName(presetId: RoomBotPresetId, name: string): boolean {
  return Object.values(ROOM_BOT_PRESET_NAMES).some(labels => labels[presetId] === name)
}
