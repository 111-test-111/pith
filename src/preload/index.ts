import type { HistoryMode } from '../shared/history'
import type { ToolPreset } from '../shared/tool-preset'
import type { TrajectoryQuery, TrajectoryPage, TrajectoryDetail, TrajectoryNodeRequest, TrajectoryNodePage } from '../shared/types'
import type { PanelLayout, WindowResizeDTO } from '../shared/workspace-layout'
import type { ImageReplayRequest, ImageReplaySnapshot } from '../shared/image-replay'
import type { GoalActionRequest, GoalActionResult } from '../shared/goal'
import type {
  VisualizationFrameEvent, VisualizationFrameOptions, VisualizationOpenResult, VisualizationRequest,
  VisualizationScrollEvent, VisualizationSelectEvent, VisualizationSelectReply, VisualizationTheme
} from '../shared/visualization'
import type { RoomBot, RoomBotInput, RoomClearInput, RoomInput, RoomInstallPresetInput, RoomMember, RoomMemberInput, RoomMessage, RoomResult, RoomSendInput,
  RoomSnapshot, RoomSuggestedModels, RoomSummary, RoomsCatalog, RoomsEvent } from '../shared/rooms'
import type { VisionModelSelection, PromptAdmissionDTO } from '../shared/vision'
import type { SessionNamingModelSelection } from '../shared/session-naming'
import type { ComposerPredictionRequest } from '../shared/composer-prediction'
import type { ComposerDraftUpdate } from '../shared/composer-draft'
import type { MemoryExcerpt, MemoryFileLocation, MemoryList, MemoryListRequest, MemoryOrganizationFolder, MemoryOrganizationState, MemoryRecord,
  MemoryRef, MemoryResult, MemorySaveRequest, MemorySourceLocation } from '../shared/memory'
import type { WebsiteFaviconPage } from '../shared/website-favicon'
import type { SshEvent, SshOutputDTO, SshOutputRequest, SshPanelRequest, SshPanelResult, SshSessionDTO } from '../shared/ssh'
import type { GitBranch, GitChange, GitCommitDetails, GitCommitFile, GitDiff, GitDiffRequest, GitDiscardPreview, GitGraph, GitGraphRequest, GitHistory, GitHistoryRequest, GitMutation, GitMutationReceipt, GitRepository, GitResult, GitSummary, GitWorkspaceRequest } from '../shared/git'
import type { AskUserAnswer } from '../shared/ask-user'
import type { ResourceResult, ResourceRuntimeDTO, ResourceStorageDTO } from '../shared/resources'
import type { BinaryPreviewRequest, PreviewResult } from '../shared/file-preview'
import type { OfficePreviewRequest, OfficePreviewResult } from '../shared/office-preview'
import type { TexPreviewRequest, TexPreviewUpdate } from '../shared/tex-preview'
import type {
  BrowserDownloadInfo,
  BrowserFindRequest,
  BrowserFindResult,
  BrowserFocusGuestPayload,
  BrowserGuestAppShortcutInfo,
  BrowserGuestShortcutInfo,
  BrowserPageMeta,
  BrowserPopupInfo,
  BrowserSeenPayload,
  BrowserSearchEngine,
  ElementAtInfo
} from '../shared/browser'
import type { RewindPatchDTO, RewindStatsDTO, RewindStatsTargetDTO } from '../shared/types'
import type { ScheduledTasksSnapshotDTO, ScheduledRunOutputDTO, ScheduledTaskResult } from '../shared/types'
import type { ScheduledTask, ScheduledTaskRun } from '../shared/scheduled-tasks'
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AppInfoDTO,
  PlanModeRequest, PlanDocumentRequest, PlanStateDTO, PlanDocumentDTO, PlanApprovalDTO, PlanActionResult,
  BrowserImportDiscoveryDTO,
  BrowserImportResultDTO,
  BrowserImportStatusDTO,
  BrowserStatusDTO,
  RewindResult,
  RewindListDTO,
  RewindPreviewDTO,
  RewindCommitDTO,
  RewindRequest,
  BashTaskDTO,
  BashTaskOutputDTO,
  DebugPanelRequest,
  DebugSourceRequest,
  DebugSourceContentDTO,
  DebugSessionDTO,
  DebugTerminalRequest,
  DebugTerminalResult,
  BashTaskRequest,
  AppendPromptDTO,
  BuiltInSystemPromptDTO,
  AuthPromptDTO,
  AuthNotifyDTO,
  CatalogRecommendationDTO,
  ContextDetailDTO,
  CustomModelDTO,
  DefaultModelDTO,
  DiscoveredModelDTO,
  DockUnreadCountDTO,
  FileHitDTO,
  FilePathKind,
  FilePreviewDTO,
  AttachmentPreviewDTO,
  FileBrowserRequest,
  FileActionResultDTO,
  FileDefaultAppDTO,
  FileDirectoryDTO,
  FileTreeSearchDTO,
  FileTreeSearchRequest,
  FileDocumentDTO,
  HtmlPreviewDTO,
  HtmlPreviewLinkDTO,
  FileGitDiffDTO,
  FontDataDTO,
  PdfStatDTO,
  TableSliceDTO,
  TableStatDTO,
  ForkResultDTO,
  ImageContent,
  ModelConfigSourceDTO,
  ModelDTO,
  ModelsConfigDTO,
  McpConfigScope,
  McpConfigWriteBase,
  McpServerDetailDTO,
  McpSignInRequest,
  McpSignInResult,
  McpStateDTO,
  McpStatusPushDTO,
  McpUpsertServerPayload,
  PiEvent,
  PromptPayload,
  ProviderDTO,
  ProviderModelDTO,
  QueueActionPayload,
  RecalledItemDTO,
  ResendPayload,
  ContinuePayload,
  InitSnapshotDTO,
  SessionSnapshotDTO,
  SessionSearchRequest,
  SessionSearchResultDTO,
  SessionSummaryDTO,
  SideChatAskPayload,
  SideChatAskResult,
  SideChatEvent,
  SkillContentDTO,
  StartupSessionMode,
  SubagentActionPayload,
  SubagentProfileCreatePayload,
  SubagentProfileDefaultsPayload,
  SubagentProfilesDTO,
  SubagentRunDTO,
  TestModelMode,
  TestModelResultDTO,
  ThinkingLevel,
  SandboxEscalationDecision,
  SandboxMode,
  TerminalCreatePayload,
  TerminalCreateResult,
  TerminalEvent,
  ToolCatalogDTO,
  UsageStatsDTO,
  WindowFocusDTO,
  WindowTheme
} from '../shared/types'

let sshSubscriptions = 0
const api = {
  roomsCatalog: (): Promise<RoomsCatalog> => ipcRenderer.invoke('rooms:catalog'),
  roomsSuggestedModels: (): Promise<RoomSuggestedModels> => ipcRenderer.invoke('rooms:suggestedModels'),
  roomsSaveBot: (input: RoomBotInput): Promise<RoomResult<RoomBot>> => ipcRenderer.invoke('rooms:saveBot', input),
  roomsInstallPreset: (input: RoomInstallPresetInput): Promise<RoomResult<RoomBot>> => ipcRenderer.invoke('rooms:installPreset', input),
  roomsArchiveBot: (input: { id: string; expectedRevision: number }): Promise<RoomResult<null>> => ipcRenderer.invoke('rooms:archiveBot', input),
  roomsSetTemplate: (input: { text: string; expectedRevision: number }): Promise<RoomResult<null>> => ipcRenderer.invoke('rooms:setTemplate', input),
  roomsSaveRoom: (input: RoomInput): Promise<RoomResult<RoomSummary>> => ipcRenderer.invoke('rooms:saveRoom', input),
  roomsSaveMember: (input: RoomMemberInput): Promise<RoomResult<RoomMember>> => ipcRenderer.invoke('rooms:saveMember', input),
  roomsArchiveRoom: (input: { id: string; expectedRevision: number }): Promise<RoomResult<null>> => ipcRenderer.invoke('rooms:archiveRoom', input),
  roomsListArchivedRooms: (): Promise<RoomResult<RoomSummary[]>> => ipcRenderer.invoke('rooms:listArchivedRooms'),
  roomsRestoreRoom: (input: { id: string; expectedRevision: number }): Promise<RoomResult<null>> => ipcRenderer.invoke('rooms:restoreRoom', input),
  roomsDeleteArchivedRoom: (input: { id: string; expectedRevision: number }): Promise<RoomResult<null>> => ipcRenderer.invoke('rooms:deleteArchivedRoom', input),
  roomsClear: (input: RoomClearInput): Promise<RoomResult<null>> => ipcRenderer.invoke('rooms:clear', input),
  roomsSnapshot: (roomId: string, beforeSeq?: number): Promise<RoomResult<RoomSnapshot>> => ipcRenderer.invoke('rooms:snapshot', roomId, beforeSeq),
  roomsSend: (input: RoomSendInput): Promise<RoomResult<RoomMessage>> => ipcRenderer.invoke('rooms:send', input),
  roomsSetPaused: (input: { roomId: string; paused: boolean }): Promise<RoomResult<null>> => ipcRenderer.invoke('rooms:setPaused', input),
  roomsStopMember: (input: { roomId: string; memberId: string }): Promise<RoomResult<null>> => ipcRenderer.invoke('rooms:stopMember', input),
  roomsRetry: (input: { roomId: string; runId: string }): Promise<RoomResult<null>> => ipcRenderer.invoke('rooms:retry', input),
  roomsPickDirectory: (): Promise<{ path: string } | { cancelled: true }> => ipcRenderer.invoke('rooms:pickDirectory'),
  onRoomsEvent: (listener: (event: RoomsEvent) => void) => subscribe('rooms:event', listener),
  gitStatus: (request: GitWorkspaceRequest): Promise<GitResult<GitRepository>> => ipcRenderer.invoke('git:status', request),
  gitSummary: (request: GitWorkspaceRequest): Promise<GitResult<GitSummary>> => ipcRenderer.invoke('git:summary', request),
  gitTreeStatus: (request: GitWorkspaceRequest): Promise<GitResult<GitChange[]>> => ipcRenderer.invoke('git:treeStatus', request),
  gitDiff: (request: GitDiffRequest): Promise<GitResult<GitDiff>> => ipcRenderer.invoke('git:diff', request),
  gitBranches: (request: GitWorkspaceRequest): Promise<GitResult<GitBranch[]>> => ipcRenderer.invoke('git:branches', request),
  gitHistory: (request: GitHistoryRequest): Promise<GitResult<GitHistory>> => ipcRenderer.invoke('git:history', request),
  gitGraph: (request: GitGraphRequest): Promise<GitResult<GitGraph>> => ipcRenderer.invoke('git:graph', request),
  gitCommitDetails: (request: GitWorkspaceRequest & { commit: string }): Promise<GitResult<GitCommitDetails>> => ipcRenderer.invoke('git:commitDetails', request),
  gitCommitFiles: (request: GitWorkspaceRequest & { commit: string }): Promise<GitResult<GitCommitFile[]>> => ipcRenderer.invoke('git:commitFiles', request),
  gitPrepareDiscard: (request: GitWorkspaceRequest & { revision: string; paths: string[] }): Promise<GitResult<GitDiscardPreview>> => ipcRenderer.invoke('git:prepareDiscard', request),
  gitExecute: (request: GitMutation): Promise<GitResult<GitMutationReceipt>> => ipcRenderer.invoke('git:execute', request),
  gitCancel: (request: GitWorkspaceRequest & { id: string }): Promise<GitResult<void>> => ipcRenderer.invoke('git:cancel', request),

  platform: process.platform,
  rewindList: (path: string): Promise<RewindResult<RewindListDTO>> => ipcRenderer.invoke('rewind:list', path),
  rewindPreview: (path: string, checkpoint: string, action?: 'undo' | 'redo'): Promise<RewindResult<RewindPreviewDTO>> => ipcRenderer.invoke('rewind:preview', path, checkpoint, action),
  rewindPreviewFile: (path: string, token: string, file: string): Promise<RewindResult<RewindPreviewDTO>> => ipcRenderer.invoke('rewind:preview-file', path, token, file),
  rewindStats: (path: string, token: string, file: string, area: 'worktree' | 'index', stage?: number): Promise<RewindResult<RewindStatsDTO>> => ipcRenderer.invoke('rewind:stats', path, token, file, area, stage),
  rewindStatsBatch: (path: string, token: string, targets: RewindStatsTargetDTO[]): Promise<RewindResult<RewindStatsDTO[]>> => ipcRenderer.invoke('rewind:stats-batch', path, token, targets),
  rewindPatch: (path: string, token: string, file: string, area: 'worktree' | 'index', stage?: number): Promise<RewindResult<RewindPatchDTO>> => ipcRenderer.invoke('rewind:patch', path, token, file, area, stage),
  rewindRestore: (request: RewindRequest): Promise<RewindResult<RewindCommitDTO>> => ipcRenderer.invoke('rewind:restore', request),
  rewindRecover: (path: string, operationId: string): Promise<RewindResult<RewindCommitDTO>> => ipcRenderer.invoke('rewind:recover', path, operationId),

  // The editor receives update failures as data so the revision status survives
  // the context bridge. The other operations expose their unwrapped values.
  scheduledSnapshot: (): Promise<ScheduledTasksSnapshotDTO> => ipcRenderer.invoke('scheduled:snapshot').then(scheduledUnwrap<ScheduledTasksSnapshotDTO>),
  scheduledRunOutput: (runId: string): Promise<ScheduledRunOutputDTO> =>
    ipcRenderer.invoke('scheduled:runOutput', runId).then(scheduledUnwrap<ScheduledRunOutputDTO>),
  scheduledGet: (id: string): Promise<{ task: ScheduledTask; runs: ScheduledTaskRun[] }> =>
    ipcRenderer.invoke('scheduled:get', id).then(scheduledUnwrap<{ task: ScheduledTask; runs: ScheduledTaskRun[] }>),
  scheduledCreate: (input: unknown): Promise<ScheduledTask> => ipcRenderer.invoke('scheduled:create', input).then(scheduledUnwrap<ScheduledTask>),
  scheduledUpdate: (id: string, patch: Record<string, unknown>, revision?: number): Promise<ScheduledTaskResult<ScheduledTask>> =>
    ipcRenderer.invoke('scheduled:update', id, patch, revision),
  scheduledDelete: (id: string, revision?: number): Promise<void> =>
    ipcRenderer.invoke('scheduled:delete', id, revision).then(scheduledUnwrap<void>),
  scheduledRunNow: (id: string, revision?: number): Promise<ScheduledTaskRun> =>
    ipcRenderer.invoke('scheduled:runNow', id, revision).then(scheduledUnwrap<ScheduledTaskRun>),
  scheduledCancelRun: (runId: string): Promise<ScheduledTaskRun> =>
    ipcRenderer.invoke('scheduled:cancelRun', runId).then(scheduledUnwrap<ScheduledTaskRun>),
  scheduledMarkRead: (runId: string): Promise<ScheduledTaskRun> =>
    ipcRenderer.invoke('scheduled:markRead', runId).then(scheduledUnwrap<ScheduledTaskRun>),
  scheduledMarkUnread: (runId: string): Promise<ScheduledTaskRun> =>
    ipcRenderer.invoke('scheduled:markUnread', runId).then(scheduledUnwrap<ScheduledTaskRun>),
  scheduledDeleteRuns: (ids: string[]): Promise<{ deleted: number }> =>
    ipcRenderer.invoke('scheduled:deleteRuns', ids).then(scheduledUnwrap<{ deleted: number }>),
  /** Folder dialog for the scheduled-task editor; unlike pickDirectory it never
   * rewrites the app's current folder, so its result is not a task envelope. */
  scheduledPickDirectory: (): Promise<{ path: string } | { cancelled: true }> =>
    ipcRenderer.invoke('scheduled:pickDirectory'),
  onRewind: (listener: (event: { sessionPath: string }) => void) => subscribe('pi:rewind', listener),
  setCheckpointsEnabled: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('app:setCheckpointsEnabled', enabled),
  /** Toggles the browser_* agent tools for sessions (Settings → Browser). The
   * preference persists app-wide; main applies it to new sessions and live
   * reloads. */
  setBrowserAgentTools: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('app:setBrowserAgentTools', enabled),
  setBrowserSearchEngine: (engine: BrowserSearchEngine): Promise<BrowserSearchEngine> =>
    ipcRenderer.invoke('app:setBrowserSearchEngine', engine),
  onBrowserSearchEngineChanged: (cb: (engine: BrowserSearchEngine) => void) =>
    subscribe('browser:searchEngineChanged', cb),
  trajectoryPage: (query: TrajectoryQuery): Promise<TrajectoryPage> => ipcRenderer.invoke('trajectory:page', query),
  trajectoryDetail: (path: string, id: string): Promise<TrajectoryDetail> => ipcRenderer.invoke('trajectory:detail', path, id),
  trajectoryNode: (request: TrajectoryNodeRequest): Promise<TrajectoryNodePage> => ipcRenderer.invoke('trajectory:node', request),
  exportTrajectory: (path: string, id: string): Promise<FileActionResultDTO> => ipcRenderer.invoke('trajectory:export', path, id),
  onTrajectoryChanged: (listener: (value: { sessionPath: string }) => void) => subscribe('pi:trajectory', listener),
  setStartup: (mode: StartupSessionMode): Promise<StartupSessionMode> =>
    ipcRenderer.invoke('app:setStartup', mode),
  setWindowTheme: (theme: WindowTheme): void => ipcRenderer.send('window:setTheme', theme),
  observeWindowResize: (listener: (state: WindowResizeDTO) => void): (() => void) => {
    const off = subscribe('window:resizeState', listener)
    ipcRenderer.send('window:requestResizeState')
    return off
  },
  setWindowPanelWidths: (panels: PanelLayout | null): void => ipcRenderer.send('window:panelWidths', panels),
  observeWindowFocus: (listener: (state: WindowFocusDTO) => void): (() => void) => {
    const off = subscribe('window:focusState', listener)
    ipcRenderer.send('window:requestFocusState')
    return off
  },
  setDockUnreadCount: (update: DockUnreadCountDTO): void => ipcRenderer.send('app:setDockUnreadCount', update),
  setAlwaysOnTop: (flag: boolean): Promise<boolean> => ipcRenderer.invoke('window:setAlwaysOnTop', flag),
  terminalCreate: (payload: TerminalCreatePayload): Promise<TerminalCreateResult> =>
    ipcRenderer.invoke('terminal:create', payload),
  terminalInput: (id: string, data: string, binary = false): void =>
    ipcRenderer.send('terminal:command', { type: 'input', id, data, binary }),
  terminalResize: (id: string, cols: number, rows: number): void =>
    ipcRenderer.send('terminal:command', { type: 'resize', id, cols, rows }),
  terminalAck: (id: string, chars: number): void =>
    ipcRenderer.send('terminal:command', { type: 'ack', id, chars }),
  terminalClose: (id: string): void =>
    ipcRenderer.send('terminal:command', { type: 'close', id }),
  onTerminalEvent: (listener: (event: TerminalEvent) => void) => subscribe('terminal:event', listener),
  listSshSessions: (): Promise<SshSessionDTO[]> => ipcRenderer.invoke('ssh:list'),
  sshOutput: (request: SshOutputRequest): Promise<SshOutputDTO> => ipcRenderer.invoke('ssh:output', request),
  sshPanelAction: (request: SshPanelRequest): Promise<SshPanelResult> => ipcRenderer.invoke('ssh:action', request),
  sshAck: (id: string, chars: number): void => ipcRenderer.send('ssh:ack', id, chars),
  onSshEvent: (listener: (event: SshEvent) => void) => {
    const off = subscribe('ssh:event', listener)
    if (sshSubscriptions++ === 0) ipcRenderer.send('ssh:watch', true)
    let closed = false
    return () => { if (closed) return; closed = true; off(); if (--sshSubscriptions === 0) ipcRenderer.send('ssh:watch', false) }
  },
  listBashTasks: (sessionPath: string): Promise<BashTaskDTO[]> => ipcRenderer.invoke('bash:list', sessionPath),
  bashTaskOutput: (request: BashTaskRequest): Promise<BashTaskOutputDTO> => ipcRenderer.invoke('bash:output', request),
  stopBashTask: (request: BashTaskRequest): Promise<BashTaskDTO> => ipcRenderer.invoke('bash:stop', request),
  onBashTask: (listener: (task: BashTaskDTO) => void) => subscribe('pi:bash-task', listener),
  /** Settings → General: enable/disable the DAP debugger tool. */
  setDebugEnabled: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('app:setDebugEnabled', enabled),
  debugList: (sessionPath: string): Promise<DebugSessionDTO[]> =>
    ipcRenderer.invoke('debug:list', sessionPath),
  /** Panel-driven debug actions (step buttons, variable expansion, console
   * paging); shares the live session with the model's debug tool. */
  debugAction: (request: DebugPanelRequest): Promise<unknown> =>
    ipcRenderer.invoke('debug:action', request),
  debugSource: (request: DebugSourceRequest): Promise<DebugSourceContentDTO> => ipcRenderer.invoke('debug:source', request),
  onDebugEvent: (listener: (session: DebugSessionDTO) => void) => subscribe('debug:event', listener),
  /** DAP runInTerminal relay: main asks the renderer to host the debuggee in a
   * sidebar terminal tab; answer with debugTerminalResponse. */
  onDebugTerminalRequest: (listener: (request: DebugTerminalRequest) => void) => subscribe('debug:terminal-request', listener),
  debugTerminalResponse: (result: DebugTerminalResult): void =>
    ipcRenderer.send('debug:terminal-response', result),
  setBashMaxWaitMs: (value: number): Promise<number> => ipcRenderer.invoke('app:setBashMaxWaitMs', value),
  /** Auto-settle deadline for an unanswered ask_user_question panel, in seconds. */
  setAskUserTimeoutSeconds: (value: number): Promise<number> =>
    ipcRenderer.invoke('app:setAskUserTimeoutSeconds', value),
  /** Provider request timeout for an unanswered model request, in seconds. */
  setResponseTimeoutSeconds: (value: number): Promise<number> =>
    ipcRenderer.invoke('app:setResponseTimeoutSeconds', value),
  /** Settings → General: allow the composer's model and permission selectors to
   * change while a run is streaming. */
  setAllowMidRunChanges: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('app:setAllowMidRunChanges', enabled),
  setSandboxMode: (mode: SandboxMode): Promise<SandboxMode> => ipcRenderer.invoke('app:setSandboxMode', mode),
  /** Change one session's mode; resolves with that session's fresh snapshot. */
  exportPlan: (request: PlanDocumentRequest): Promise<PlanActionResult<{ cancelled: boolean }>> => ipcRenderer.invoke('plan:export', request),
  setSessionMode: (request: PlanModeRequest): Promise<PlanActionResult<PlanStateDTO>> => ipcRenderer.invoke('plan:setMode', request),
  goalAction: (request: GoalActionRequest): Promise<GoalActionResult> => ipcRenderer.invoke('goal:action', request),
  getPlanState: (path: string): Promise<PlanStateDTO> => ipcRenderer.invoke('plan:state', path),
  readPlanDocument: (request: PlanDocumentRequest): Promise<PlanActionResult<PlanDocumentDTO>> => ipcRenderer.invoke('plan:document', request),
  approvePlan: (request: PlanDocumentRequest): Promise<PlanActionResult<PlanApprovalDTO>> => ipcRenderer.invoke('plan:approve', request),
  resetPlanApproval: (request: PlanDocumentRequest): Promise<PlanActionResult<PlanStateDTO>> => ipcRenderer.invoke('plan:resetApproval', request),
  setSessionSandboxMode: (sessionPath: string, mode: SandboxMode): Promise<SessionSnapshotDTO> =>
    ipcRenderer.invoke('sandbox:setMode', sessionPath, mode),
  /** Compact this session now or at its next complete response/tool boundary. */
  compactSession: (sessionPath: string): Promise<SessionSnapshotDTO> =>
    ipcRenderer.invoke('pi:compact', sessionPath),
  /** Re-read extensions/skills/prompts/context files on demand (the CLI's
   * `/reload`). Refused while that session runs. */
  reloadSession: (sessionPath: string): Promise<SessionSnapshotDTO> =>
    ipcRenderer.invoke('pi:reload', sessionPath),
  /** The session's current effective system prompt, read live off the SDK on
   * every call; the active session answers when no path is given. */
  systemPrompt: (sessionPath?: string): Promise<string> =>
    ipcRenderer.invoke('pi:systemPrompt', sessionPath),
  /** Answer one pending sandbox escalation for a session. */
  respondEscalation: (requestId: string, sessionPath: string, decision: SandboxEscalationDecision): Promise<boolean> =>
    ipcRenderer.invoke('sandbox:respondEscalation', requestId, sessionPath, decision),
  /** Answer (or dismiss) one pending ask_user_question set for a session. */
  respondAskUser: (requestId: string, ownerPath: string, payload: { answers?: AskUserAnswer[]; cancelled?: boolean }): Promise<boolean> =>
    ipcRenderer.invoke('askUser:respond', requestId, ownerPath, payload),
  /** The user touched the panel: main cancels the auto-settle countdown. */
  askUserEngage: (requestId: string, ownerPath: string): Promise<boolean> =>
    ipcRenderer.invoke('askUser:engage', requestId, ownerPath),
  listSubagents: (sessionPath: string): Promise<SubagentRunDTO[]> => ipcRenderer.invoke('subagents:list', sessionPath),
  /** One session's transcript without making it the active session. */
  peekSession: (path: string): Promise<SessionSnapshotDTO> => ipcRenderer.invoke('pi:peekSession', path),
  subagentAction: (payload: SubagentActionPayload): Promise<PromptAdmissionDTO | void> => ipcRenderer.invoke('subagents:action', payload),
  setSubagentsEnabled: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('subagents:setEnabled', enabled),
  setSubagentReuseEnabled: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('subagents:setReuseEnabled', enabled),
  setSubagentCommsEnabled: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('subagents:setCommsEnabled', enabled),
  setSubagentTurnLimitOverrideEnabled: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('subagents:setTurnLimitOverrideEnabled', enabled),
  setSubagentMaxTurns: (value: number | null): Promise<number | null> => ipcRenderer.invoke('subagents:setMaxTurns', value),
  setSubagentMaxConcurrent: (value: number): Promise<number> =>
    ipcRenderer.invoke('subagents:setMaxConcurrent', value),
  /** Every subagent profile visible in the active workspace (Settings →
   * Subagents), plus the directories a new file can land in. Each profile is
   * an ordinary Markdown file; there is no builtin split. */
  subagentProfiles: (): Promise<SubagentProfilesDTO> => ipcRenderer.invoke('subagents:profiles'),
  /** Create one new profile file; resolves with the fresh list/dirs (live
   * sessions reload so the agent tool roster picks it up). */
  createSubagentProfile: (payload: SubagentProfileCreatePayload): Promise<SubagentProfilesDTO> =>
    ipcRenderer.invoke('subagents:createProfile', payload),
  /** Rewrite one profile's `tools:` frontmatter line; resolves with the fresh
   * list/dirs (live sessions reload so the agent tool roster updates). */
  setSubagentProfileTools: (filePath: string, tools: 'all' | string[]): Promise<SubagentProfilesDTO> =>
    ipcRenderer.invoke('subagents:setProfileTools', filePath, tools),
  setSubagentProfileDefaults: (filePath: string, defaults: SubagentProfileDefaultsPayload): Promise<SubagentProfilesDTO> =>
    ipcRenderer.invoke('subagents:setProfileDefaults', filePath, defaults),
  appInfo: (): Promise<AppInfoDTO> => ipcRenderer.invoke('app:info'),
  setAutoNameSessions: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('app:setAutoNameSessions', enabled),
  setComposerPredictions: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('app:setComposerPredictions', enabled),
  officePreviewEnabled: (): Promise<boolean> => ipcRenderer.invoke('app:officePreviewEnabled'),
  setOfficePreviewEnabled: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('app:setOfficePreviewEnabled', enabled),
  onOfficePreviewEnabledChanged: (listener: (enabled: boolean) => void) => subscribe('app:officePreviewEnabledChanged', listener),
  setNewChatToolPreset: (preset: ToolPreset): Promise<ToolPreset> =>
    ipcRenderer.invoke('app:setNewChatToolPreset', preset),
  setHistoryMode: (mode: HistoryMode): Promise<HistoryMode> => ipcRenderer.invoke('app:setHistoryMode', mode),
  setHistoryEvidence: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('app:setHistoryEvidence', enabled),
  setReferenceLargeFiles: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('app:setReferenceLargeFiles', enabled),
  setContextFiles: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('app:setContextFiles', enabled),
  pickDirectory: (): Promise<{ cwd: string } | { cancelled: true }> =>
    ipcRenderer.invoke('app:pickDirectory'),

  init: (cwd?: string, includeSidebar = false): Promise<InitSnapshotDTO> =>
    ipcRenderer.invoke('pi:init', cwd, includeSidebar),
  newSession: (cwd?: string, afterProjectRemoval = false): Promise<SessionSnapshotDTO> =>
    ipcRenderer.invoke('pi:newSession', cwd, afterProjectRemoval),
  openSession: (path: string, cwd?: string): Promise<SessionSnapshotDTO> =>
    ipcRenderer.invoke('pi:openSession', path, cwd),
  listSessions: (): Promise<SessionSummaryDTO[]> => ipcRenderer.invoke('pi:listSessions'),
  searchSessions: (request: SessionSearchRequest): Promise<SessionSearchResultDTO> =>
    ipcRenderer.invoke('pi:searchSessions', request),
  usageStats: (): Promise<UsageStatsDTO | null> => ipcRenderer.invoke('pi:usageStats'),
  onUsageStatsUpdated: (cb: (stats: UsageStatsDTO) => void): (() => void) => subscribe('pi:usageStatsUpdated', cb),
  resourceRuntime: (): Promise<ResourceResult<ResourceRuntimeDTO>> => ipcRenderer.invoke('resources:runtime'),
  resourceStorage: (): Promise<ResourceResult<ResourceStorageDTO>> => ipcRenderer.invoke('resources:storage'),
  contextDetail: (sessionPath?: string): Promise<ContextDetailDTO> =>
    ipcRenderer.invoke('pi:contextDetail', sessionPath),
  contextMemories: (sessionPath?: string): Promise<MemoryExcerpt[]> =>
    ipcRenderer.invoke('pi:contextMemories', sessionPath),
  memoryList: (request: MemoryListRequest): Promise<MemoryList> => ipcRenderer.invoke('memory:list', request),
  memoryFileLocation: (): Promise<MemoryFileLocation> => ipcRenderer.invoke('memory:fileLocation'),
  memoryOrganization: (): Promise<MemoryOrganizationState> => ipcRenderer.invoke('memory:organization'),
  organizeMemory: (locale: string): Promise<MemoryOrganizationState> => ipcRenderer.invoke('memory:organize', locale),
  openMemoryOrganizationFolder: (kind: MemoryOrganizationFolder): Promise<boolean> => ipcRenderer.invoke('memory:openOrganizationFolder', kind),
  onMemoryOrganizationChanged: (listener: (state: MemoryOrganizationState) => void) => subscribe('memory:organizationChanged', listener),
  memoryGet: (ref: MemoryRef): Promise<MemoryRecord | null> => ipcRenderer.invoke('memory:get', ref),
  memorySave: (request: MemorySaveRequest): Promise<MemoryResult<MemoryRecord>> => ipcRenderer.invoke('memory:save', request),
  memoryForget: (ref: MemoryRef): Promise<MemoryResult<null>> => ipcRenderer.invoke('memory:forget', ref),
  memorySource: (ref: MemoryRef): Promise<MemorySourceLocation | null> => ipcRenderer.invoke('memory:source', ref),
  setMemoryEnabled: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('memory:setEnabled', enabled),
  onMemoryChanged: (listener: () => void) => subscribe('memory:changed', listener),
  deleteSession: (path: string): Promise<void> =>
    ipcRenderer.invoke('pi:deleteSession', path),
  renameSession: (path: string, name: string): Promise<void> =>
    ipcRenderer.invoke('pi:renameSession', path, name),
  deleteFolder: (cwd: string): Promise<void> =>
    ipcRenderer.invoke('pi:deleteFolder', cwd),
  prompt: (payload: PromptPayload): Promise<PromptAdmissionDTO> =>
    ipcRenderer.invoke('pi:prompt', payload),
  /**
   * Side chat (`/btw`): one no-tools question per call, streamed back on
   * `pi:side-chat`. The exchange list lives in the renderer, so main holds no
   * side-chat state between questions.
   */
  sideChatAsk: (payload: SideChatAskPayload): Promise<SideChatAskResult> =>
    ipcRenderer.invoke('pi:sideChatAsk', payload),
  composerPrediction: (request: ComposerPredictionRequest): Promise<string | null> =>
    ipcRenderer.invoke('pi:composerPrediction', request),
  cancelComposerPrediction: (request: ComposerPredictionRequest): Promise<void> =>
    ipcRenderer.invoke('pi:cancelComposerPrediction', request),
  saveComposerDraft: (update: ComposerDraftUpdate): void => ipcRenderer.send('pi:updateComposerDraft', update),
  sideChatAbort: (exchangeId: string): Promise<{ accepted: boolean }> =>
    ipcRenderer.invoke('pi:sideChatAbort', exchangeId),
  clearQueue: (stopping = false): Promise<{ steering: RecalledItemDTO[]; followUp: RecalledItemDTO[] }> =>
    ipcRenderer.invoke('pi:clearQueue', stopping),
  queueAction: (payload: QueueActionPayload): Promise<{ accepted: boolean }> =>
    ipcRenderer.invoke('pi:queueAction', payload),
  abort: (): Promise<{ accepted: boolean }> => ipcRenderer.invoke('pi:abort'),
  resendMessage: (payload: ResendPayload): Promise<SessionSnapshotDTO> =>
    ipcRenderer.invoke('pi:resendMessage', payload),
  continueMessage: (payload: ContinuePayload): Promise<void> =>
    ipcRenderer.invoke('pi:continueMessage', payload),
  imageReplays: (sessionPath: string): Promise<ImageReplaySnapshot> => ipcRenderer.invoke('pi:imageReplays', sessionPath),
  retryPresentedImage: (request: ImageReplayRequest): Promise<void> => ipcRenderer.invoke('pi:retryPresentedImage', request),
  cancelImageReplay: (sessionPath: string, id: string): Promise<void> => ipcRenderer.invoke('pi:cancelImageReplay', sessionPath, id),
  onImageReplays: (listener: (snapshot: ImageReplaySnapshot) => void) => subscribe('pi:image-replays', listener),
  forkFromMessage: (timestamp: number): Promise<ForkResultDTO> =>
    ipcRenderer.invoke('pi:forkFromMessage', timestamp),
  setModel: (providerId: string, modelId: string): Promise<SessionSnapshotDTO> =>
    ipcRenderer.invoke('pi:setModel', providerId, modelId),
  setThinkingLevel: (level: ThinkingLevel): Promise<SessionSnapshotDTO> =>
    ipcRenderer.invoke('pi:setThinkingLevel', level),
  providers: (): Promise<ProviderDTO[]> => ipcRenderer.invoke('pi:providers'),
  models: (): Promise<ModelDTO[]> => ipcRenderer.invoke('pi:models'),
  login: (providerId: string, kind: 'api_key' | 'oauth'): Promise<void> =>
    ipcRenderer.invoke('pi:login', providerId, kind),
  cancelLogin: (providerId: string): Promise<void> =>
    ipcRenderer.invoke('pi:loginCancel', providerId),
  logout: (providerId: string): Promise<void> => ipcRenderer.invoke('pi:logout', providerId),
  deleteProvider: (providerId: string): Promise<void> => ipcRenderer.invoke('pi:deleteProvider', providerId),

  modelsConfig: (): Promise<ModelsConfigDTO> => ipcRenderer.invoke('pi:modelsConfig'),
  saveModelsConfig: (config: ModelsConfigDTO): Promise<ModelsConfigDTO> =>
    ipcRenderer.invoke('pi:saveModelsConfig', config),
  providerModels: (providerId: string): Promise<ProviderModelDTO[]> =>
    ipcRenderer.invoke('pi:providerModels', providerId),
  discoverModels: (providerId: string): Promise<DiscoveredModelDTO[]> =>
    ipcRenderer.invoke('pi:discoverModels', providerId),
  testModel: (providerId: string, model: CustomModelDTO, mode?: TestModelMode): Promise<TestModelResultDTO> =>
    ipcRenderer.invoke('pi:testModel', providerId, model, mode),
  defaultModel: (): Promise<DefaultModelDTO | null> => ipcRenderer.invoke('pi:defaultModel'),
  setDefaultModel: (providerId: string, modelId: string): Promise<void> =>
    ipcRenderer.invoke('pi:setDefaultModel', providerId, modelId),
  visionModel: (): Promise<VisionModelSelection | null> => ipcRenderer.invoke('pi:visionModel'),
  sessionNamingModel: (): Promise<SessionNamingModelSelection | null> => ipcRenderer.invoke('pi:sessionNamingModel'),
  setSessionNamingModel: (value: SessionNamingModelSelection | null): Promise<SessionNamingModelSelection | null> => ipcRenderer.invoke('pi:setSessionNamingModel', value),
  setVisionModel: (value: VisionModelSelection | null): Promise<VisionModelSelection | null> => ipcRenderer.invoke('pi:setVisionModel', value),
  catalogPreset: (providerId: string, modelId: string): Promise<CatalogRecommendationDTO> =>
    ipcRenderer.invoke('pi:catalogPreset', providerId, modelId),
  configuredModels: (): Promise<ModelConfigSourceDTO[]> =>
    ipcRenderer.invoke('pi:configuredModels'),

  builtInSystemPrompt: (): Promise<BuiltInSystemPromptDTO> => ipcRenderer.invoke('pi:builtInSystemPrompt'),
  appendPrompt: (): Promise<AppendPromptDTO> => ipcRenderer.invoke('pi:appendPrompt'),
  setAppendPrompt: (text: string): Promise<AppendPromptDTO> =>
    ipcRenderer.invoke('pi:setAppendPrompt', text),

  toolsCatalog: (): Promise<ToolCatalogDTO> => ipcRenderer.invoke('pi:toolsCatalog'),
  // ---- Settings → MCP (Pi native config files and observed SDK tools) ----
  mcpState: (): Promise<McpStateDTO> => ipcRenderer.invoke('pi:mcpState'),
  mcpWriteConfig: (scope: McpConfigScope, content: string, base?: McpConfigWriteBase): Promise<McpStateDTO> =>
    ipcRenderer.invoke('pi:mcpWriteConfig', scope, content, base),
  mcpSetServerDisabled: (name: string, disabled: boolean): Promise<McpStateDTO> =>
    ipcRenderer.invoke('pi:mcpSetServerDisabled', name, disabled),
  mcpServerDetail: (name: string): Promise<McpServerDetailDTO> =>
    ipcRenderer.invoke('pi:mcpServerDetail', name),
  mcpSignIn: (request: McpSignInRequest): Promise<McpSignInResult> =>
    ipcRenderer.invoke('pi:mcpSignIn', request),
  mcpCancelSignIn: (requestId: string): Promise<boolean> =>
    ipcRenderer.invoke('pi:mcpCancelSignIn', requestId),
  mcpUpsertServer: (payload: McpUpsertServerPayload): Promise<McpStateDTO> =>
    ipcRenderer.invoke('pi:mcpUpsertServer', payload),
  mcpDeleteServer: (path: string, name: string): Promise<McpStateDTO> =>
    ipcRenderer.invoke('pi:mcpDeleteServer', path, name),
  /** Sequence-free live status snapshots from the adapter's extension bus. */
  onMcpStatus: (listener: (push: McpStatusPushDTO) => void) => subscribe('pi:mcp-status', listener),
  setExtensionEnabled: (id: string, enabled: boolean): Promise<ToolCatalogDTO> =>
    ipcRenderer.invoke('pi:setExtensionEnabled', id, enabled),
  updateExtension: (source: string): Promise<ToolCatalogDTO> =>
    ipcRenderer.invoke('pi:updateExtension', source),
  removeExtension: (source: string): Promise<ToolCatalogDTO> =>
    ipcRenderer.invoke('pi:removeExtension', source),
  installExtension: (source: string): Promise<ToolCatalogDTO> =>
    ipcRenderer.invoke('pi:installExtension', source),
  setSkillModelInvocation: (filePath: string, disabled: boolean): Promise<ToolCatalogDTO> =>
    ipcRenderer.invoke('pi:setSkillModelInvocation', filePath, disabled),
  readSkill: (filePath: string): Promise<SkillContentDTO> =>
    ipcRenderer.invoke('pi:readSkill', filePath),

  searchFiles: (query: string): Promise<FileHitDTO[]> =>
    ipcRenderer.invoke('files:search', query),
  resolveFilePath: (request: FileBrowserRequest): Promise<string> => ipcRenderer.invoke('files:resolvePath', request),
  filePathKind: (request: FileBrowserRequest): Promise<FilePathKind> => ipcRenderer.invoke('files:pathKind', request),
  listRecentFiles: (cwd: string): Promise<string[]> => ipcRenderer.invoke('files:listRecent', cwd),
  recordRecentFile: (request: FileBrowserRequest): Promise<void> => ipcRenderer.invoke('files:recordRecent', request),
  clearRecentFiles: (cwd: string): Promise<void> => ipcRenderer.invoke('files:clearRecent', cwd),
  onRecentFilesChanged: (listener: () => void) => subscribe('files:recentChanged', listener),
  readFile: (path: string, mode?: 'metadata'): Promise<FilePreviewDTO> => ipcRenderer.invoke('files:read', path, mode),
  listFileDirectory: (request: FileBrowserRequest, offset?: number): Promise<FileDirectoryDTO> => ipcRenderer.invoke('files:directory', request, offset),
  searchFileTree: (request: FileTreeSearchRequest): Promise<FileTreeSearchDTO> => ipcRenderer.invoke('files:searchTree', request),
  cancelFileTreeSearch: (id: string): void => ipcRenderer.send('files:cancelTreeSearch', id),
  readFileDocument: (request: FileBrowserRequest): Promise<FileDocumentDTO> => ipcRenderer.invoke('files:document', request),
  readAttachmentPreview: (request: FileBrowserRequest): Promise<AttachmentPreviewDTO | null> => ipcRenderer.invoke('files:attachmentPreview', request),
  fileDefaultApp: (request: FileBrowserRequest): Promise<FileDefaultAppDTO | null> => ipcRenderer.invoke('files:defaultApp', request),
  htmlPreview: (request: FileBrowserRequest): Promise<HtmlPreviewDTO> => ipcRenderer.invoke('files:htmlPreview', request),
  openVisualization: (request: VisualizationRequest, options: VisualizationFrameOptions): Promise<VisualizationOpenResult> =>
    ipcRenderer.invoke('visualization:open', request, options),
  closeVisualization: (mountId: string): Promise<void> => ipcRenderer.invoke('visualization:close', mountId),
  updateVisualizationTheme: (mountId: string, theme: VisualizationTheme): Promise<void> => ipcRenderer.invoke('visualization:theme', mountId, theme),
  onVisualizationFrame: (listener: (event: VisualizationFrameEvent) => void) => subscribe('visualization:frame', listener),
  onVisualizationScroll: (listener: (event: VisualizationScrollEvent) => void) => subscribe('visualization:scroll', listener),
  onVisualizationSelect: (listener: (event: VisualizationSelectEvent) => void) => subscribe('visualization:select', listener),
  replyToVisualizationSelect: (mountId: string, reply: VisualizationSelectReply): Promise<void> =>
    ipcRenderer.invoke('visualization:select-reply', mountId, reply),
  onVisualizationAvailable: (listener: () => void) => subscribe('visualization:available', listener),
  prepareOfficePreview: (request: OfficePreviewRequest): Promise<OfficePreviewResult> => ipcRenderer.invoke('files:officePreview', request),
  officePdfRange: (id: string, begin: number, end: number): Promise<Uint8Array> => ipcRenderer.invoke('files:officePdfRange', id, begin, end),
  releaseOfficePreview: (id: string): void => ipcRenderer.send('files:releaseOfficePreview', id),
  openTexPreview: (request: TexPreviewRequest): void => ipcRenderer.send('files:openTexPreview', request),
  setTexPreviewActive: (id: string, active: boolean): void => ipcRenderer.send('files:setTexPreviewActive', id, active),
  recompileTexPreview: (id: string): void => ipcRenderer.send('files:recompileTexPreview', id),
  releaseTexPreview: (id: string): void => ipcRenderer.send('files:releaseTexPreview', id),
  onTexPreviewState: (listener: (update: TexPreviewUpdate) => void) => subscribe('files:texPreviewState', listener),
  texPdfRange: (id: string, begin: number, end: number): Promise<Uint8Array> => ipcRenderer.invoke('files:texPdfRange', id, begin, end),
  onHtmlPreviewLink: (listener: (link: HtmlPreviewLinkDTO) => void) => subscribe('files:htmlLink', listener),
  onHtmlPreviewFind: (listener: (webContentsId: number) => void) => subscribe('files:htmlFind', listener),
  readFileGitDiff: (request: FileBrowserRequest): Promise<FileGitDiffDTO> => ipcRenderer.invoke('files:gitDiff', request),
  /** PDF preview reads: the size, then exactly the byte ranges pdf.js asks for
   * (`end` exclusive, see shared/pdf.ts). */
  pdfStat: (request: FileBrowserRequest): Promise<PdfStatDTO> => ipcRenderer.invoke('files:pdfStat', request),
  pdfRange: (request: FileBrowserRequest, begin: number, end: number): Promise<Uint8Array> => ipcRenderer.invoke('files:pdfRange', request, begin, end),
  /** The bytes of a font file, for `new FontFace(family, buffer)`. A font is
   * deliberately not served over `pith-media` (see main/font.ts). */
  fontData: (request: FileBrowserRequest): Promise<FontDataDTO> => ipcRenderer.invoke('files:fontData', request),
  /** Table preview reads: the format/delimiter, record-aligned text slices of a
   * delimited file, and raw byte ranges of a spreadsheet's ZIP (shared/table.ts). */
  tableStat: (request: FileBrowserRequest): Promise<TableStatDTO> => ipcRenderer.invoke('files:tableStat', request),
  tableSlice: (request: FileBrowserRequest, offset: number, maxBytes?: number): Promise<TableSliceDTO> => ipcRenderer.invoke('files:tableSlice', request, offset, maxBytes),
  tableRange: (request: FileBrowserRequest, begin: number, end: number): Promise<Uint8Array> => ipcRenderer.invoke('files:tableRange', request, begin, end),
  binaryPreview: (request: BinaryPreviewRequest): Promise<PreviewResult> => ipcRenderer.invoke('files:binaryPreview', request),
  cancelBinaryPreview: (id: string): void => ipcRenderer.send('files:cancelBinaryPreview', id),
  saveFileCopy: (path: string): Promise<FileActionResultDTO> => ipcRenderer.invoke('files:saveCopy', path),
  readImage: (path: string): Promise<ImageContent | null> =>
    ipcRenderer.invoke('files:readImage', path),
  /**
   * Absolute path backing a File from a file picker, drag-drop or paste.
   * Electron removed the old non-standard `File.path` in v32; `webUtils` is its
   * supported replacement and must run here in the preload. Returns '' for a
   * File with no local backing (e.g. dragged out of a browser page).
   */
  pathForFile: (file: Parameters<typeof webUtils.getPathForFile>[0]): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },

  openPath: (path: string): Promise<string> => ipcRenderer.invoke('shell:openPath', path),
  showInFolder: (path: string): Promise<void> => ipcRenderer.invoke('shell:showInFolder', path),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:openExternal', url),

  // ---- Embedded browser (shared/browser.ts; the service lives in main) ----
  browserStatus: (): Promise<BrowserStatusDTO> => ipcRenderer.invoke('browser:status'),
  browserFaviconPage: (url: string): Promise<WebsiteFaviconPage | null> => ipcRenderer.invoke('browser:favicon-page', url),
  browserFaviconImage: (url: string): Promise<string | null> => ipcRenderer.invoke('browser:favicon-image', url),
  /** Ensures the browser service's CDP connection exists (idempotent, cheap
   *  once connected). Local-row restore must await this BEFORE materializing
   *  marker webviews — a guest that predates the connection can never be
   *  runtime-registered (iron 7). */
  browserEnsureService: (): Promise<void> => ipcRenderer.invoke('browser:ensureService'),
  /** Grants the one-time consent, then resolves with the fresh status. */
  browserConsent: (): Promise<BrowserStatusDTO> => ipcRenderer.invoke('browser:consent'),
  browserCreatePage: (url?: string, sessionId?: string): Promise<BrowserPageMeta> =>
    ipcRenderer.invoke('browser:createPage', url, sessionId),
  browserClosePage: (id: string): Promise<void> => ipcRenderer.invoke('browser:closePage', id),
  /** Toolbar reload, driven by the service (`goto(currentUrl)` — the CDP
   *  Page.reload command kills the guest). Resolves false only for a row the
   *  service does not drive, where the caller falls back to the element API. */
  browserReload: (id: string): Promise<boolean> => ipcRenderer.invoke('browser:reload', id),
  /** Registers a guest the service does not know yet (state-only until a
   * reconcile upgrades it to a full registration). */
  browserSeen: (payload: BrowserSeenPayload): Promise<void> =>
    ipcRenderer.invoke('browser:seen', payload),
  browserFind: (request: BrowserFindRequest): void => ipcRenderer.send('browser:find', request),
  onBrowserFindResult: (cb: (result: BrowserFindResult) => void) => subscribe('browser:find-result', cb),
  /** Resolves the element under viewport coordinates (human annotation). */
  browserElementAt: (id: string, x: number, y: number): Promise<ElementAtInfo | null> =>
    ipcRenderer.invoke('browser:elementAt', id, x, y),
  /** All guest pages follow the app theme (errors are swallowed in main). */
  browserTheme: (colorScheme: 'dark' | 'light'): Promise<void> =>
    ipcRenderer.invoke('browser:theme', colorScheme),
  /** Wipes the browser partition's storage (login states included); the
   * renderer menu confirms twice. */
  browserClearData: (): Promise<void> => ipcRenderer.invoke('browser:clearData'),
  /** Chrome login-state import: profile discovery, import, inventory and removal. Main alone decrypts; the renderer receives counts/error codes, never cookie values. */
  browserImportSources: (): Promise<BrowserImportDiscoveryDTO> => ipcRenderer.invoke('browser:importSources'),
  browserOpenPrivacySettings: (): Promise<void> => ipcRenderer.invoke('browser:openPrivacySettings'),
  browserImportCookies: (profileId: string): Promise<BrowserImportResultDTO> =>
    ipcRenderer.invoke('browser:importCookies', profileId),
  browserImportStatus: (): Promise<BrowserImportStatusDTO> => ipcRenderer.invoke('browser:importStatus'),
  browserClearImported: (): Promise<{ removed: number; failed: number }> =>
    ipcRenderer.invoke('browser:clearImported'),
  onBrowserState: (cb: (status: BrowserStatusDTO) => void) => subscribe('browser:state', cb),
  onBrowserPopup: (cb: (payload: BrowserPopupInfo) => void) =>
    subscribe('browser:popup', cb),
  onBrowserDownload: (cb: (payload: BrowserDownloadInfo) => void) =>
    subscribe('browser:download', cb),
  /** Guest-focused browser-owned keys (⌘±/0 zoom, ⌘F find, ⌘P print), intercepted
   *  by main before the guest acts on them (before-input-event); the pane routes
   *  zoom through the app ladder and f/p to the selected page's find/print. */
  onBrowserGuestShortcut: (cb: (payload: BrowserGuestShortcutInfo) => void) =>
    subscribe('browser:guest-shortcut', cb),
  /** Renderer shortcut identities let main intercept guest keys and forward browser:guest-app-shortcut to the app dispatcher. send needs no reply and is a no-op when fixture handlers are absent. */
  setBrowserAppShortcuts: (identities: string[]): void => {
    ipcRenderer.send('browser:setAppShortcuts', identities)
  },
  onBrowserGuestAppShortcut: (cb: (payload: BrowserGuestAppShortcutInfo) => void) =>
    subscribe('browser:guest-app-shortcut', cb),
  /** A pointer press inside a webview guest, relayed by main: guest input never
   *  reaches the host DOM, so host-side overlays use this as their outside-press
   *  (the ⋮ popover closes when the user clicks the page). */
  onBrowserGuestPointer: (cb: () => void) => subscribe('browser:guest-pointer', () => cb()),
  /** Before agent keyboard input, focus the requested guest <webview> and acknowledge it. Main waits for the acknowledgement (BrowserService.focusGuestForKeys). */
  onBrowserFocusGuest: (cb: (payload: BrowserFocusGuestPayload) => void) =>
    subscribe('browser:focus-guest', cb),
  browserFocusGuestDone: (requestId: number): Promise<void> =>
    ipcRenderer.invoke('browser:focus-guest-done', requestId),

  onEvent: (listener: (event: PiEvent) => void) => subscribe('pi:event', listener),
  /** Side-chat stream (deltas and the terminal status of one exchange). */
  onSideChatEvent: (listener: (event: SideChatEvent) => void) =>
    subscribe('pi:side-chat', listener),
  onAuthPrompt: (listener: (prompt: AuthPromptDTO) => void) =>
    subscribe('pi:auth-prompt', listener),
  onAuthDismiss: (listener: (payload: { requestId?: string; providerId?: string }) => void) =>
    subscribe('pi:auth-dismiss', listener),
  onAuthNotify: (listener: (notify: AuthNotifyDTO) => void) =>
    subscribe('pi:auth-notify', listener),
  replyAuth: (requestId: string, value: string | null) =>
    ipcRenderer.send('pi:auth-reply', { requestId, value })
}

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: unknown, payload: T) => listener(payload)
  ipcRenderer.on(channel, wrapped as never)
  return () => ipcRenderer.removeListener(channel, wrapped as never)
}

/** Unwrap scheduled task replies whose callers consume the value directly. */
function scheduledUnwrap<T>(result: ScheduledTaskResult<T>): T {
  if (!result.ok) throw Object.assign(new Error(result.error), { status: result.status })
  return result.value
}

contextBridge.exposeInMainWorld('pi', api)

export type PiApi = typeof api
