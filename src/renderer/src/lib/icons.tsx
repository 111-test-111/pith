import { forwardRef, type ForwardRefExoticComponent, type RefAttributes } from 'react'
import { HugeiconsIcon, type HugeiconsIconProps, type IconSvgElement } from '@hugeicons/react'
import {
  AddCircleIcon,
  AiContentGenerator01Icon,
  AiEditingIcon,
  Alert01Icon,
  AlertCircleIcon,
  Analytics03Icon,
  AnonymousIcon,
  ArcherIcon,
  ArrowBigRightDashIcon,
  ArrowDown02Icon,
  ArrowDownToLineIcon,
  ArrowDownWideNarrowIcon,
  ArrowExpand01Icon,
  ArrowLeft02Icon,
  ArrowRight02Icon,
  ArrowShrink01Icon,
  ArrowUp02Icon,
  ArrowUpDownIcon,
  ArrowUpFromLineIcon,
  ArrowUpNarrowWideIcon,
  ArrowUpRight01Icon,
  Attachment01Icon,
  BadgeCheckIcon,
  BanIcon,
  BellIcon,
  Blockchain04Icon,
  BookDownloadIcon,
  BookOpenTextIcon,
  BookSearchIcon,
  Bookmark01Icon,
  BoxesIcon,
  BracesIcon,
  Brain03Icon,
  BubbleChatNotificationIcon,
  BugIcon,
  CameraIcon,
  Cancel01Icon,
  CancelCircleIcon,
  CancelSquareIcon,
  ChartAnalysisIcon,
  Chatting01Icon,
  CheckIcon,
  CheckmarkCircle02Icon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  ChevronsDownUpIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleIcon,
  CircleOffIcon,
  Clock01Icon,
  Clock02Icon,
  Clock03Icon,
  CloudDownloadIcon,
  CodesandboxIcon,
  Columns3CogIcon,
  Comment03Icon,
  CompassIcon,
  ComputerTerminal02Icon,
  ConnectIcon,
  CoPresentIcon,
  Copy01Icon,
  CrowdfundingIcon,
  DatabaseIcon,
  Delete02Icon,
  DiffIcon,
  Download01Icon,
  Edit02Icon,
  EnergyEllipseIcon,
  EyeIcon,
  EyeOffIcon,
  FileAddIcon,
  FileClockIcon,
  FileCodeIcon,
  FileDiffIcon,
  FilePenIcon,
  FileSearchCornerIcon,
  FileSearchIcon,
  FileSecurityIcon,
  FileTextIcon,
  FileXIcon,
  FirstAidKitIcon,
  FlashIcon,
  FlaskConicalIcon,
  FlowSquareIcon,
  FocusIcon,
  FoldHorizontalIcon,
  Folder01Icon,
  Folder02Icon,
  FolderAddIcon,
  FolderArchiveIcon,
  FolderKanbanIcon,
  FolderPlusIcon,
  FolderSearchIcon,
  FolderTreeIcon,
  FunctionSquareIcon,
  GavelIcon,
  GeometricShapes01Icon,
  GitForkIcon,
  GitMergeIcon,
  GitPullRequestIcon,
  GlobalIcon,
  HandIcon,
  HelpCircleIcon,
  HashIcon,
  Home03Icon,
  Hospital02Icon,
  Image03Icon,
  InboxIcon,
  InfoIcon,
  InstallingUpdatesIcon,
  KeyRoundIcon,
  KeyboardIcon,
  LayersIcon,
  LayoutDashboardIcon,
  LicensePinIcon,
  LightbulbIcon,
  Link02Icon,
  LinkBackwardIcon,
  LinkForwardIcon,
  ListChecksIcon,
  ListFilterIcon,
  ListIndentIncreaseIcon,
  ListTreeIcon,
  LoaderCircleIcon,
  LogoutCircle01Icon,
  MailReceive02Icon,
  MailReply02Icon,
  MessageCirclePlusIcon,
  MessageMultiple02Icon,
  MessageSquareIcon,
  MessageSquareTextIcon,
  MessengerIcon,
  MinusSignIcon,
  MonitorIcon,
  Moon02Icon,
  MoreHorizontalIcon,
  MoreVerticalIcon,
  MousePointer01Icon,
  MousePointerClickIcon,
  MusicNoteIcon,
  NavigationIcon,
  Navigator02Icon,
  NetworkIcon,
  NewspaperIcon,
  NoteAddIcon,
  PaletteIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PanelRightCloseIcon,
  PanelRightOpenIcon,
  PaperclipIcon,
  PauseIcon,
  PenTool02Icon,
  PencilEdit02Icon,
  PencilLineIcon,
  PictureInPictureOnIcon,
  PlayIcon,
  PlusIcon,
  PlusMinus02Icon,
  PowerIcon,
  PrinterIcon,
  PuzzleIcon,
  QuillWrite01Icon,
  Refresh04Icon,
  RefreshCwIcon,
  ReplaceAllIcon,
  SafariIcon,
  ScanSearchIcon,
  ScanTextIcon,
  ScrollTextIcon,
  Search01Icon,
  SearchCodeIcon,
  SearchXIcon,
  SendIcon,
  Settings01Icon,
  Settings02Icon,
  ShieldCheckIcon,
  SmartphoneIcon,
  SourceCodeCircleIcon,
  SourceCodeIcon,
  SparklesIcon,
  SquareArrowUpRightIcon,
  SquareDashedIcon,
  SquareDotIcon,
  SquareIcon,
  SquarePlusIcon,
  StampIcon,
  StepForwardIcon,
  SubtitleIcon,
  Sun01Icon,
  Target01Icon,
  TerminalIcon,
  TextFontIcon,
  TextIcon,
  TextSearchIcon,
  TextWrapIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  TimerIcon,
  TimeScheduleIcon,
  Unarchive03Icon,
  Undo02Icon,
  UnfoldHorizontalIcon,
  UnfoldMoreIcon,
  UploadIcon,
  UserArrowLeftRightIcon,
  UserEdit01Icon,
  UserIcon,
  VolumeHighIcon,
  VolumeXIcon,
  WandSparklesIcon,
  Wrench01Icon,
  ZoomInIcon,
  ZoomOutIcon
} from '@hugeicons/core-free-icons'
import {
  RiAddBoxLine,
  RiAddLine,
  RiAlertLine,
  RiArchive2Line,
  RiArrowDownLine,
  RiArrowDownSLine,
  RiArrowGoBackLine,
  RiArrowLeftLine,
  RiArrowLeftSLine,
  RiArrowRightLine,
  RiArrowRightSLine,
  RiArrowRightUpBoxLine,
  RiArrowRightUpLine,
  RiArrowUpDownLine,
  RiArrowUpLine,
  RiArrowUpSLine,
  RiArticleLine,
  RiAttachmentLine,
  RiFilter3Line,
  RiHashtag,
  RiInboxUnarchiveLine,
  RiBarChartBoxLine,
  RiBookOpenLine,
  RiBookReadLine,
  RiBookmark3Line,
  RiBox3Line,
  RiBracesLine,
  RiBrainLine,
  RiBug2Line,
  RiCalendarCheckLine,
  RiCameraLine,
  RiChat2Line,
  RiChat4Line,
  RiChatDownloadLine,
  RiChatNewLine,
  RiChatUploadLine,
  RiCheckLine,
  RiCheckboxBlankCircleLine,
  RiCheckboxBlankLine,
  RiCheckboxCircleLine,
  RiCheckboxLine,
  RiChromeLine,
  RiCloseCircleLine,
  RiCloseLargeLine,
  RiClosedCaptioningLine,
  RiCodeBoxLine,
  RiCollapseDiagonalLine,
  RiCompass3Line,
  RiComputerLine,
  RiContractLeftRightLine,
  RiContractUpDownLine,
  RiCursorLine,
  RiDashboardLine,
  RiDatabase2Line,
  RiDeleteBin6Line,
  RiDeviceLine,
  RiDownload2Line,
  RiDownloadCloud2Line,
  RiDownloadLine,
  RiDraftLine,
  RiDragMove2Line,
  RiDrawLine,
  RiEdit2Line,
  RiEditBoxLine,
  RiEditLine,
  RiEqualizer3Line,
  RiErrorWarningLine,
  RiExpandDiagonalLine,
  RiExpandLeftRightLine,
  RiExpandUpDownLine,
  RiEyeLine,
  RiEyeOffLine,
  RiFileAddLine,
  RiFileCloseLine,
  RiFileCodeLine,
  RiFileCopyLine,
  RiFileDownloadLine,
  RiFileEditLine,
  RiFileHistoryLine,
  RiFileSearchLine,
  RiFileShield2Line,
  RiFileTextLine,
  RiFindReplaceLine,
  RiFirstAidKitLine,
  RiFlashlightLine,
  RiFlaskLine,
  RiFlowChart,
  RiFocus3Line,
  RiFolder2Line,
  RiFolder3Line,
  RiFolderAddLine,
  RiFolderChartLine,
  RiFolderInfoLine,
  RiFolderKeyholeLine,
  RiFolderTransferLine,
  RiFontFamily,
  RiFontSize,
  RiFunctions,
  RiGitBranchLine,
  RiGitMergeLine,
  RiGitPullRequestLine,
  RiGraduationCapLine,
  RiGroupLine,
  RiHammerLine,
  RiHand,
  RiHistoryLine,
  RiHome4Line,
  RiImage2Line,
  RiImageAddLine,
  RiInbox2Line,
  RiIndentIncrease,
  RiInformationLine,
  RiKey2Line,
  RiKeyboardBoxLine,
  RiLayoutColumnLine,
  RiLayoutRight2Line,
  RiLightbulbFlashLine,
  RiLink,
  RiListCheck3,
  RiListView,
  RiLoader3Line,
  RiLoader4Line,
  RiLogoutBoxLine,
  RiMacbookLine,
  RiMagicLine,
  RiMoonLine,
  RiMore2Line,
  RiMoreLine,
  RiMusic2Line,
  RiNavigationLine,
  RiNotification3Line,
  RiPaletteLine,
  RiPauseLine,
  RiPenNibLine,
  RiPencilAiLine,
  RiPictureInPicture2Line,
  RiPlayLine,
  RiPlayReverseLargeLine,
  RiPlug3Line,
  RiPresentationLine,
  RiPrinterLine,
  RiProhibitedLine,
  RiPushpinLine,
  RiQuestionLine,
  RiQuillPenLine,
  RiQuoteText,
  RiRefreshLine,
  RiRemixLine,
  RiRobot2Line,
  RiRouteLine,
  RiScan2Line,
  RiScanLine,
  RiSearchLine,
  RiSendPlane2Line,
  RiSettings3Line,
  RiShapesLine,
  RiShieldCheckLine,
  RiShutDownLine,
  RiSidebarFoldLine,
  RiSidebarUnfoldLine,
  RiSkipForwardLine,
  RiSortAsc,
  RiSortDesc,
  RiSparklingLine,
  RiStackLine,
  RiStethoscopeLine,
  RiStickyNoteAddLine,
  RiStore2Line,
  RiSubtractLine,
  RiSunLine,
  RiTargetLine,
  RiTerminalBoxLine,
  RiTerminalLine,
  RiTextWrap,
  RiThumbDownLine,
  RiThumbUpLine,
  RiTimeLine,
  RiTimer2Line,
  RiTodoLine,
  RiUnpinLine,
  RiUpload2Line,
  RiUploadLine,
  RiUser3Line,
  RiUserReceivedLine,
  RiVerifiedBadgeLine,
  RiVolumeMuteLine,
  RiVolumeUpLine,
  RiVolumeVibrateLine,
  RiWrenchLine,
  RiZoomInLine,
  RiZoomOutLine,
  type RemixiconComponentType
} from '@remixicon/react'
import { UI_ICON_SIZE, UI_ICON_STROKE } from './icon-metrics'
import {
  DiffArtwork, DiffSideBySideRoundedArtwork, DiffSideBySideSquareArtwork, DiffStackedRoundedArtwork, DiffStackedSquareArtwork,
  McpSquareArtwork,
  PiMarkArtwork, PinArtwork, PinOffArtwork, restoreSquareArtwork, SquareDotArtwork,
  type AppArtworkComponent
} from './app-artwork'
import { KEYCAP_ARTWORK } from './keycap-artwork'
import { useUiStyle } from './ui-style'

/**
 * The single entry point for app and beUI glyphs. Square interfaces use Remix Line;
 * rounded and squircle interfaces share Hugeicons Stroke Rounded on its native 24 grid.
 * GLYPHS pairs both drawings under stable semantic names. Remix choices favour
 * centered, nearly square silhouettes with a readable semantic match. Both
 * families keep their native 24-grid drawings at every UI size. Native paths
 * are never stretched, clipped or rounded to match the interface's corners.
 *
 * Remix Line draws filled outlines; Hugeicons preserves native 1.5 strokes and filled
 * details. Stroke overrides belong only to the stroke family. SVG refs, CSS
 * sizing, colour and accessibility pass through both official renderers.
 * File types use FileTypeIcon's native/angular Pierre adapter. Keyboard-only
 * Lucide artwork and provider/Pith branding keep their own geometry in all styles.
 */
export type IconProps = Omit<HugeiconsIconProps, 'ref' | 'icon' | 'altIcon' | 'showAlt'>
export type IconComponent = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>

// Glyphs marked with this symbol use their rounded artwork in every style.
const sharedArtwork = Symbol('shared artwork')
type Glyph = { rounded: IconSvgElement | AppArtworkComponent; square: RemixiconComponentType | typeof sharedArtwork | null }

// Position whole pack drawings on the 24 grid. Leave room above the arrow
// head and tail for separate scope marks.
type RestoreBadge = readonly [IconSvgElement, string]
function restoreRoundedArtwork(...badges: RestoreBadge[]): IconSvgElement {
  const layers: RestoreBadge[] = [[LinkBackwardIcon, 'translate(1 2.4)'], ...badges]
  return layers.flatMap(([artwork, transform], layer) => artwork.map(([element, attributes], index) => [
    element, { ...attributes, transform, key: `${layer}-${index}` }
  ] as const))
}

const restoreConversationRoundedBadge = [Comment03Icon, 'translate(12.5 -0.15) scale(0.47)'] as const
const RestoreFilesRoundedArtwork = /* @__PURE__ */ restoreRoundedArtwork([PlusMinus02Icon, 'translate(13.15 -0.6) scale(0.47)'])
const RestoreConversationRoundedArtwork = /* @__PURE__ */ restoreRoundedArtwork(restoreConversationRoundedBadge)
const RestoreFilesAndConversationRoundedArtwork = /* @__PURE__ */ restoreRoundedArtwork(
  [PlusMinus02Icon, 'translate(-0.775 -0.78) scale(0.415)'], restoreConversationRoundedBadge
)

const LinkBackwardSquareArtwork = /* @__PURE__ */ restoreSquareArtwork()
const restoreFilesSquareBadge = <HugeiconsIcon icon={PlusMinus02Icon} size={9.36} />
const restoreConversationSquareBadge = <RiChat4Line size={10.75} x={13.2} y={-0.9} />
const RestoreFilesSquareArtwork = /* @__PURE__ */ restoreSquareArtwork(
  <g transform="translate(13.2 0.25)">{restoreFilesSquareBadge}</g>
)
const RestoreConversationSquareArtwork = /* @__PURE__ */ restoreSquareArtwork(restoreConversationSquareBadge)
const RestoreFilesAndConversationSquareArtwork = /* @__PURE__ */ restoreSquareArtwork(<>
  <g transform="translate(-0.8 -0.75)">{restoreFilesSquareBadge}</g>
  {restoreConversationSquareBadge}
</>)

/** Deliberately prefer a balanced silhouette over a literal semantic match. */
const GLYPHS = {
  AlertCircle: { rounded: AlertCircleIcon, square: RiErrorWarningLine },
  AlertTriangle: { rounded: Alert01Icon, square: RiAlertLine },
  Anonymous: { rounded: AnonymousIcon, square: RiRobot2Line },
  Appearance: { rounded: PaletteIcon, square: RiDrawLine },
  ArrowBigRightDash: { rounded: ArrowBigRightDashIcon, square: RiArrowRightLine },
  ArrowDown: { rounded: ArrowDown02Icon, square: RiArrowDownLine },
  ArrowDownToLine: { rounded: ArrowDownToLineIcon, square: RiDownload2Line },
  ArrowDownUp: { rounded: ArrowUpDownIcon, square: RiArrowUpDownLine },
  ArrowDownWideNarrow: { rounded: ArrowDownWideNarrowIcon, square: RiSortDesc },
  ArrowLeft: { rounded: ArrowLeft02Icon, square: RiArrowLeftLine },
  ArrowLeftFromLine: { rounded: LinkBackwardIcon, square: RiLogoutBoxLine },
  ArrowRight: { rounded: ArrowRight02Icon, square: RiArrowRightLine },
  ArrowUp: { rounded: ArrowUp02Icon, square: RiArrowUpLine },
  ArrowUpFromLine: { rounded: ArrowUpFromLineIcon, square: RiUpload2Line },
  ArrowUpNarrowWide: { rounded: ArrowUpNarrowWideIcon, square: RiSortAsc },
  ArrowUpRight: { rounded: ArrowUpRight01Icon, square: RiArrowRightUpLine },
  ArrowsInLineHorizontal: { rounded: FoldHorizontalIcon, square: RiContractLeftRightLine },
  ArrowsOutLineHorizontal: { rounded: UnfoldHorizontalIcon, square: RiExpandLeftRightLine },
  Article: { rounded: NewspaperIcon, square: RiArticleLine },
  Archive: { rounded: FolderArchiveIcon, square: RiArchive2Line },
  ArchiveRestore: { rounded: Unarchive03Icon, square: RiInboxUnarchiveLine },
  // Reference a previewed file into the composer draft.
  AttachFile: { rounded: Attachment01Icon, square: RiAttachmentLine },
  Hash: { rounded: HashIcon, square: RiHashtag },
  // The sandbox modes: hands off the filesystem, allowed to edit the workspace.
  // Hugeicons' hand and user-with-pencil carry the rounded styles; the square
  // family draws the same read-only hand and the file-edit glyph it always had.
  Hand: { rounded: HandIcon, square: RiHand },
  UserEdit: { rounded: UserEdit01Icon, square: RiFileEditLine },
  ListFilter: { rounded: ListFilterIcon, square: RiFilter3Line },
  Backspace: { rounded: KEYCAP_ARTWORK.Backspace, square: null },
  BadgeCheck: { rounded: BadgeCheckIcon, square: RiVerifiedBadgeLine },
  Ban: { rounded: BanIcon, square: RiProhibitedLine },
  Bell: { rounded: BellIcon, square: RiNotification3Line },
  BookDownload: { rounded: BookDownloadIcon, square: RiFileDownloadLine },
  BookOpen: { rounded: Blockchain04Icon, square: RiMacbookLine },
  // The read tool keeps its square book artwork; rounded styles use the document glyph.
  BookOpenCheck: { rounded: FileTextIcon, square: RiBookOpenLine },
  BookOpenText: { rounded: BookOpenTextIcon, square: RiBookReadLine },
  Bug: { rounded: BugIcon, square: RiBug2Line },
  Bookmark: { rounded: Bookmark01Icon, square: RiBookmark3Line },
  BookSearch: { rounded: BookSearchIcon, square: RiFileSearchLine },
  Bot: { rounded: AnonymousIcon, square: RiRobot2Line },
  Boxes: { rounded: BoxesIcon, square: RiBox3Line },
  Braces: { rounded: BracesIcon, square: RiBracesLine },
  Brain: { rounded: Brain03Icon, square: RiBrainLine },
  CalendarCheck: { rounded: TimeScheduleIcon, square: RiCalendarCheckLine },
  Camera: { rounded: CameraIcon, square: RiCameraLine },
  Chart: { rounded: Analytics03Icon, square: RiBarChartBoxLine },
  ChartAnalysis: { rounded: ChartAnalysisIcon, square: RiBarChartBoxLine },
  Chat01: { rounded: Chatting01Icon, square: RiChat4Line },
  ChatAdd: { rounded: MessengerIcon, square: RiChatNewLine },
  Chats: { rounded: AnonymousIcon, square: RiChat4Line },
  Check: { rounded: CheckIcon, square: RiCheckLine },
  CheckCircle2: { rounded: CheckmarkCircle02Icon, square: RiCheckboxCircleLine },
  CheckSquareOffset: { rounded: CircleCheckIcon, square: RiCheckboxLine },
  ChevronDown: { rounded: ChevronDownIcon, square: RiArrowDownSLine },
  ChevronLeft: { rounded: ChevronLeftIcon, square: RiArrowLeftSLine },
  ChevronRight: { rounded: ChevronRightIcon, square: RiArrowRightSLine },
  ChevronUp: { rounded: ChevronUpIcon, square: RiArrowUpSLine },
  ChevronsDownUp: { rounded: ChevronsDownUpIcon, square: RiContractUpDownLine },
  ChevronsUpDown: { rounded: UnfoldMoreIcon, square: RiExpandUpDownLine },
  Circle: { rounded: CircleIcon, square: RiCheckboxBlankCircleLine },
  CircleAlert: { rounded: AlertCircleIcon, square: RiErrorWarningLine },
  CircleCheck: { rounded: CheckmarkCircle02Icon, square: RiCheckboxCircleLine },
  CircleDashed: { rounded: CircleDashedIcon, square: RiLoader3Line },
  CircleHelp: { rounded: HelpCircleIcon, square: RiQuestionLine },
  CircleOff: { rounded: CircleOffIcon, square: RiProhibitedLine },
  CircleX: { rounded: CancelCircleIcon, square: RiCloseCircleLine },
  Clock: { rounded: Clock01Icon, square: RiTimeLine },
  Clock3: { rounded: Clock03Icon, square: RiTimeLine },
  CloudDownload: { rounded: CloudDownloadIcon, square: RiDownloadCloud2Line },
  Codesandbox: { rounded: CodesandboxIcon, square: RiBox3Line },
  Columns3Cog: { rounded: Columns3CogIcon, square: RiLayoutColumnLine },
  Command: { rounded: KEYCAP_ARTWORK.Command, square: null },
  CommandLine: { rounded: SourceCodeCircleIcon, square: RiTerminalBoxLine },
  Compass: { rounded: CompassIcon, square: RiCompass3Line },
  Control: { rounded: KEYCAP_ARTWORK.Control, square: null },
  CoPresent: { rounded: CoPresentIcon, square: RiPresentationLine },
  Copy: { rounded: Copy01Icon, square: RiFileCopyLine },
  Dashboard: { rounded: LayoutDashboardIcon, square: RiDashboardLine },
  Database: { rounded: DatabaseIcon, square: RiDatabase2Line },
  Diff: { rounded: DiffIcon, square: DiffArtwork },
  DiffPlusMinus: { rounded: PlusMinus02Icon, square: DiffArtwork },
  DiffSideBySide: { rounded: DiffSideBySideRoundedArtwork, square: DiffSideBySideSquareArtwork },
  DiffStacked: { rounded: DiffStackedRoundedArtwork, square: DiffStackedSquareArtwork },
  Download: { rounded: Download01Icon, square: RiDownloadLine },
  Edit02: { rounded: Edit02Icon, square: RiEditBoxLine },
  ExternalLink: { rounded: SquareArrowUpRightIcon, square: RiArrowRightUpBoxLine },
  Eye: { rounded: EyeIcon, square: RiEyeLine },
  EyeOff: { rounded: EyeOffIcon, square: RiEyeOffLine },
  FileCode2: { rounded: FileCodeIcon, square: RiFileCodeLine },
  FileDiff: { rounded: FileDiffIcon, square: DiffArtwork },
  FileHistory: { rounded: FileClockIcon, square: RiFileHistoryLine },
  FilePen: { rounded: FilePenIcon, square: RiFileEditLine },
  FilePlus2: { rounded: FileAddIcon, square: RiFileAddLine },
  FileSearch: { rounded: FileSearchIcon, square: RiFileSearchLine },
  FileSearch2: { rounded: FileSearchCornerIcon, square: RiFileSearchLine },
  FileText: { rounded: FileTextIcon, square: RiFileTextLine },
  FileX: { rounded: FileXIcon, square: RiFileCloseLine },
  FirstAidKit: { rounded: FirstAidKitIcon, square: RiFirstAidKitLine },
  Flask: { rounded: FlaskConicalIcon, square: RiFlaskLine },
  FlowSquare: { rounded: FlowSquareIcon, square: RiFlowChart },
  Focus: { rounded: FocusIcon, square: RiFocus3Line },
  Folder: { rounded: Folder01Icon, square: RiFolder3Line },
  FolderInput: { rounded: FolderAddIcon, square: RiFolderTransferLine },
  FolderKanban: { rounded: FolderKanbanIcon, square: RiFolderChartLine },
  FolderOpen: { rounded: Folder02Icon, square: RiFolder2Line },
  FolderPlus: { rounded: FolderPlusIcon, square: RiFolderAddLine },
  FolderSearch: { rounded: FolderSearchIcon, square: RiFolderInfoLine },
  FolderTree: { rounded: FolderTreeIcon, square: RiListView },
  Gavel: { rounded: GavelIcon, square: RiHammerLine },
  Subagent: { rounded: CrowdfundingIcon, square: RiGroupLine },
  GitFork: { rounded: GitForkIcon, square: RiGitBranchLine },
  GitGraph: { rounded: GitMergeIcon, square: RiGitMergeLine },
  GitPullRequest: { rounded: GitPullRequestIcon, square: RiGitPullRequestLine },
  Globe: { rounded: GlobalIcon, square: RiChromeLine },
  Globe2: { rounded: GlobalIcon, square: RiChromeLine },
  Skills: { rounded: ArcherIcon, square: RiGraduationCapLine },
  SkillsMark: { rounded: ArcherIcon, square: RiRemixLine },
  History: { rounded: Clock02Icon, square: RiHistoryLine },
  Home: { rounded: Home03Icon, square: RiHome4Line },
  Image: { rounded: Image03Icon, square: RiImage2Line },
  Inbox: { rounded: InboxIcon, square: RiInbox2Line },
  ImageIcon: { rounded: Image03Icon, square: RiImage2Line },
  ImagePlus: { rounded: Image03Icon, square: RiImageAddLine },
  Info: { rounded: InfoIcon, square: RiInformationLine },
  InstallingUpdates: { rounded: InstallingUpdatesIcon, square: RiDownloadCloud2Line },
  Keyboard: { rounded: KeyboardIcon, square: RiKeyboardBoxLine },
  KeyArrowLeft: { rounded: KEYCAP_ARTWORK.KeyArrowLeft, square: null },
  KeyArrowRight: { rounded: KEYCAP_ARTWORK.KeyArrowRight, square: null },
  KeyArrowUp: { rounded: KEYCAP_ARTWORK.KeyArrowUp, square: null },
  KeyArrowDown: { rounded: KEYCAP_ARTWORK.KeyArrowDown, square: null },
  KeyRound: { rounded: KeyRoundIcon, square: RiKey2Line },
  Layers: { rounded: LayersIcon, square: RiStackLine },
  LicensePin: { rounded: LicensePinIcon, square: sharedArtwork },
  Lightbulb: { rounded: LightbulbIcon, square: RiLightbulbFlashLine },
  Link2: { rounded: Link02Icon, square: RiLink },
  LinkBackward: { rounded: LinkBackwardIcon, square: LinkBackwardSquareArtwork },
  LinkForward: { rounded: LinkForwardIcon, square: sharedArtwork },
  LinkSimple: { rounded: Link02Icon, square: RiLink },
  ListChecks: { rounded: ListChecksIcon, square: RiListCheck3 },
  ListIndentIncrease: { rounded: ListIndentIncreaseIcon, square: RiIndentIncrease },
  ListTodo: { rounded: ListChecksIcon, square: RiTodoLine },
  ListTree: { rounded: ListTreeIcon, square: RiListView },
  Loader2: { rounded: LoaderCircleIcon, square: RiLoader4Line },
  LoaderCircle: { rounded: LoaderCircleIcon, square: RiLoader4Line },
  LogOut: { rounded: LogoutCircle01Icon, square: RiLogoutBoxLine },
  Maximize2: { rounded: ArrowExpand01Icon, square: RiExpandDiagonalLine },
  Mcp: { rounded: ConnectIcon, square: McpSquareArtwork },
  MessageCirclePlus: { rounded: MessageCirclePlusIcon, square: RiChatNewLine },
  MessageMultiple: { rounded: MessageMultiple02Icon, square: RiChat4Line },
  MessageIncoming: { rounded: MailReceive02Icon, square: RiChatDownloadLine },
  MessageOutgoing: { rounded: MailReply02Icon, square: RiChatUploadLine },
  MessageSquare: { rounded: MessageSquareIcon, square: RiChat4Line },
  MessageSquareDashed: { rounded: BubbleChatNotificationIcon, square: RiChat4Line },
  MessageSquarePlus: { rounded: AddCircleIcon, square: RiChatNewLine },
  MessageSquareText: { rounded: MessageSquareTextIcon, square: RiChat4Line },
  Minimize2: { rounded: ArrowShrink01Icon, square: RiCollapseDiagonalLine },
  Minus: { rounded: MinusSignIcon, square: RiSubtractLine },
  Monitor: { rounded: MonitorIcon, square: RiComputerLine },
  Moon: { rounded: Moon02Icon, square: RiMoonLine },
  MoreHorizontal: { rounded: MoreHorizontalIcon, square: RiMoreLine },
  MoreVertical: { rounded: MoreVerticalIcon, square: RiMore2Line },
  MousePointer2: { rounded: MousePointer01Icon, square: RiCursorLine },
  MousePointerClick: { rounded: MousePointerClickIcon, square: RiCursorLine },
  MusicNote: { rounded: MusicNoteIcon, square: RiMusic2Line },
  Navigation: { rounded: NavigationIcon, square: RiNavigationLine },
  Network: { rounded: NetworkIcon, square: RiListView },
  Option: { rounded: KEYCAP_ARTWORK.Option, square: null },
  Palette: { rounded: PaletteIcon, square: RiPaletteLine },
  Printer: { rounded: PrinterIcon, square: RiPrinterLine },
  PanelLeftClose: { rounded: PanelLeftCloseIcon, square: RiSidebarFoldLine },
  PanelLeftOpen: { rounded: PanelLeftOpenIcon, square: RiSidebarUnfoldLine },
  PanelRightClose: { rounded: PanelRightCloseIcon, square: RiLayoutRight2Line },
  PanelRightOpen: { rounded: PanelRightOpenIcon, square: RiLayoutRight2Line },
  Paperclip: { rounded: PaperclipIcon, square: RiAttachmentLine },
  PenNib: { rounded: PenTool02Icon, square: RiPenNibLine },
  Pencil: { rounded: PencilEdit02Icon, square: RiEditLine },
  PencilLine: { rounded: PencilLineIcon, square: RiEdit2Line },
  PencilSparkles: { rounded: AiEditingIcon, square: RiPencilAiLine },
  Pause: { rounded: PauseIcon, square: RiPauseLine },
  Play: { rounded: PlayIcon, square: RiPlayLine },
  PiMark: { rounded: PiMarkArtwork, square: sharedArtwork },
  Pin: { rounded: PinArtwork, square: RiPushpinLine },
  PinLocation: { rounded: PinArtwork, square: RiPushpinLine },
  PinOff: { rounded: PinOffArtwork, square: RiUnpinLine },
  PictureInPicture2: { rounded: PictureInPictureOnIcon, square: RiPictureInPicture2Line },
  Plug: { rounded: ConnectIcon, square: RiPlug3Line },
  PlugZap: { rounded: ConnectIcon, square: RiPlug3Line },
  Plus: { rounded: PlusIcon, square: RiAddLine },
  Power: { rounded: PowerIcon, square: RiShutDownLine },
  Providers: { rounded: KeyRoundIcon, square: RiFolderKeyholeLine },
  Puzzle: { rounded: PuzzleIcon, square: RiStore2Line },
  QuillWrite: { rounded: QuillWrite01Icon, square: RiQuillPenLine },
  RefreshCw: { rounded: RefreshCwIcon, square: RiRefreshLine },
  Replace: { rounded: ReplaceAllIcon, square: RiFindReplaceLine },
  RestoreConversation: { rounded: RestoreConversationRoundedArtwork, square: RestoreConversationSquareArtwork },
  RestoreFiles: { rounded: RestoreFilesRoundedArtwork, square: RestoreFilesSquareArtwork },
  RestoreFilesAndConversation: { rounded: RestoreFilesAndConversationRoundedArtwork, square: RestoreFilesAndConversationSquareArtwork },
  Rewind: { rounded: LinkBackwardIcon, square: RiPlayReverseLargeLine },
  RotateCcw: { rounded: Refresh04Icon, square: RiRefreshLine },
  Safari: { rounded: SafariIcon, square: RiCompass3Line },
  ScanSearch: { rounded: ScanSearchIcon, square: RiScan2Line },
  ScanText: { rounded: ScanTextIcon, square: RiScanLine },
  ScrollText: { rounded: ScrollTextIcon, square: RiArticleLine },
  Search: { rounded: Search01Icon, square: RiSearchLine },
  SearchCode: { rounded: SearchCodeIcon, square: RiFileSearchLine },
  SearchX: { rounded: SearchXIcon, square: RiSearchLine },
  Selection: { rounded: SquareDashedIcon, square: RiDragMove2Line },
  Send: { rounded: SendIcon, square: RiSendPlane2Line },
  Settings: { rounded: Settings01Icon, square: RiSettings3Line },
  Smartphone: { rounded: SmartphoneIcon, square: RiDeviceLine },
  Settings2: { rounded: Settings02Icon, square: RiEqualizer3Line },
  Shapes: { rounded: GeometricShapes01Icon, square: RiShapesLine },
  ShieldCheck: { rounded: ShieldCheckIcon, square: RiShieldCheckLine },
  FileShield: { rounded: FileSecurityIcon, square: RiFileShield2Line },
  SideChat: { rounded: MessengerIcon, square: RiChat2Line },
  Shift: { rounded: KEYCAP_ARTWORK.Shift, square: null },
  NotebookPen: { rounded: EnergyEllipseIcon, square: RiDraftLine },
  Notifications: { rounded: BellIcon, square: RiVolumeVibrateLine },
  Sparkles: { rounded: SparklesIcon, square: RiSparklingLine },
  SourceCodeCircle: { rounded: SourceCodeCircleIcon, square: RiCodeBoxLine },
  SourceCode: { rounded: SourceCodeIcon, square: RiCodeBoxLine },
  Square: { rounded: SquareIcon, square: RiCheckboxBlankLine },
  SquareArrowOutUpRight: { rounded: SquareArrowUpRightIcon, square: RiArrowRightUpBoxLine },
  SquareDot: { rounded: SquareDotIcon, square: SquareDotArtwork },
  SquareFunction: { rounded: FunctionSquareIcon, square: RiFunctions },
  SquarePlus: { rounded: SquarePlusIcon, square: RiAddBoxLine },
  SquareTerminal: { rounded: ComputerTerminal02Icon, square: RiTerminalBoxLine },
  Stamp: { rounded: StampIcon, square: RiVerifiedBadgeLine },
  StepForward: { rounded: StepForwardIcon, square: RiSkipForwardLine },
  Stethoscope: { rounded: Hospital02Icon, square: RiStethoscopeLine },
  StickyNotePlus: { rounded: NoteAddIcon, square: RiStickyNoteAddLine },
  Subtitle: { rounded: SubtitleIcon, square: RiClosedCaptioningLine },
  Sun: { rounded: Sun01Icon, square: RiSunLine },
  Target: { rounded: Target01Icon, square: RiTargetLine },
  Terminal: { rounded: TerminalIcon, square: RiTerminalLine },
  TextAlignCenter: { rounded: AiContentGenerator01Icon, square: RiQuoteText },
  TextFont: { rounded: TextFontIcon, square: RiFontFamily },
  TextSearch: { rounded: TextSearchIcon, square: RiFileSearchLine },
  Type: { rounded: TextIcon, square: RiFontSize },
  WrapText: { rounded: TextWrapIcon, square: RiTextWrap },
  ThumbsDown: { rounded: ThumbsDownIcon, square: RiThumbDownLine },
  ThumbsUp: { rounded: ThumbsUpIcon, square: RiThumbUpLine },
  Timer: { rounded: TimerIcon, square: RiTimer2Line },
  Tools: { rounded: Wrench01Icon, square: RiWrenchLine },
  Trash2: { rounded: Delete02Icon, square: RiDeleteBin6Line },
  Undo2: { rounded: Undo02Icon, square: RiArrowGoBackLine },
  Upload: { rounded: UploadIcon, square: RiUploadLine },
  User: { rounded: UserIcon, square: RiUser3Line },
  UserRoundArrowLeft: { rounded: UserArrowLeftRightIcon, square: RiUserReceivedLine },
  Volume2: { rounded: VolumeHighIcon, square: RiVolumeUpLine },
  VolumeX: { rounded: VolumeXIcon, square: RiVolumeMuteLine },
  WandSparkles: { rounded: WandSparklesIcon, square: RiMagicLine },
  Waypoints: { rounded: Navigator02Icon, square: RiRouteLine },
  Wrench: { rounded: Wrench01Icon, square: RiWrenchLine },
  X: { rounded: Cancel01Icon, square: RiCloseLargeLine },
  XCircle: { rounded: CancelCircleIcon, square: RiCloseCircleLine },
  XSquare: { rounded: CancelSquareIcon, square: RiCloseLargeLine },
  Zap: { rounded: FlashIcon, square: RiFlashlightLine },
  ZoomIn: { rounded: ZoomInIcon, square: RiZoomInLine },
  ZoomOut: { rounded: ZoomOutIcon, square: RiZoomOutLine },
} satisfies Record<string, Glyph>

function createIcon(name: string, glyph: Glyph): IconComponent {
  const Component = forwardRef<SVGSVGElement, IconProps>(({ size = UI_ICON_SIZE.normal, ...props }, ref) => {
    const [style] = useUiStyle()
    const SquareGlyph = glyph.square
    // Stroke-only props describe the stroke family. Filled drawings — Remix's
    // outlines and the app-owned pins — keep their own geometry and weight: a
    // stroke (or a foreign viewBox) would thicken or crop them, most visibly
    // at 16px in chrome.
    const { strokeWidth: _strokeWidth, absoluteStrokeWidth: _absoluteStrokeWidth, stroke: _stroke, fill: _fill, strokeLinecap: _strokeLinecap, strokeLinejoin: _strokeLinejoin, viewBox: _viewBox, children: _children, ...svgProps } = props
    if (style === 'square' && SquareGlyph && SquareGlyph !== sharedArtwork) {
      return (
        <SquareGlyph
          ref={ref}
          size={size}
          aria-hidden={props['aria-label'] || props['aria-labelledby'] ? undefined : true}
          focusable="false"
          data-app-icon={name}
          data-icon-family="remix"
          {...svgProps}
          stroke="none"
        />
      )
    }
    if (typeof glyph.rounded === 'function') {
      const AppGlyph = glyph.rounded
      // App-owned rounded-family artwork keeps its upstream canvas: the vendored
      // pins are filled drawings on Phosphor's 256 grid, so the family's 24
      // grid, default stroke and `fill="none"` root must not be applied.
      return (
        <AppGlyph
          ref={ref}
          size={size}
          aria-hidden={props['aria-label'] || props['aria-labelledby'] ? undefined : true}
          focusable="false"
          data-app-icon={name}
          data-icon-family="app-artwork"
          {...svgProps}
        />
      )
    }
    return (
      <HugeiconsIcon
        ref={ref}
        size={size}
        // Wrench's tiny handle dot is encoded at 2px; keep the stroke-only
        // drawing at the family's 1.5px weight without outlining filled details.
        strokeWidth={glyph.rounded === Wrench01Icon ? UI_ICON_STROKE : undefined}
        aria-hidden={props['aria-label'] || props['aria-labelledby'] ? undefined : true}
        focusable="false"
        data-app-icon={name}
        data-icon-family={SquareGlyph === null ? 'lucide-keycap' : 'hugeicons'}
        {...props}
        icon={glyph.rounded}
      />
    )
  })
  Component.displayName = name
  return Component
}

// Keep semantic names at call sites; map their artwork only here.
export const AlertCircle = /* @__PURE__ */ createIcon('AlertCircle', GLYPHS.AlertCircle)
export const AlertTriangle = /* @__PURE__ */ createIcon('AlertTriangle', GLYPHS.AlertTriangle)
export const Anonymous = /* @__PURE__ */ createIcon('Anonymous', GLYPHS.Anonymous)
export const Appearance = /* @__PURE__ */ createIcon('Appearance', GLYPHS.Appearance)
export const ArrowBigRightDash = /* @__PURE__ */ createIcon('ArrowBigRightDash', GLYPHS.ArrowBigRightDash)
export const ArrowDown = /* @__PURE__ */ createIcon('ArrowDown', GLYPHS.ArrowDown)
export const ArrowDownToLine = /* @__PURE__ */ createIcon('ArrowDownToLine', GLYPHS.ArrowDownToLine)
export const ArrowDownUp = /* @__PURE__ */ createIcon('ArrowDownUp', GLYPHS.ArrowDownUp)
export const ArrowDownWideNarrow = /* @__PURE__ */ createIcon('ArrowDownWideNarrow', GLYPHS.ArrowDownWideNarrow)
export const ArrowLeft = /* @__PURE__ */ createIcon('ArrowLeft', GLYPHS.ArrowLeft)
export const ArrowLeftFromLine = /* @__PURE__ */ createIcon('ArrowLeftFromLine', GLYPHS.ArrowLeftFromLine)
export const ArrowRight = /* @__PURE__ */ createIcon('ArrowRight', GLYPHS.ArrowRight)
export const ArrowUp = /* @__PURE__ */ createIcon('ArrowUp', GLYPHS.ArrowUp)
export const ArrowUpFromLine = /* @__PURE__ */ createIcon('ArrowUpFromLine', GLYPHS.ArrowUpFromLine)
export const ArrowUpNarrowWide = /* @__PURE__ */ createIcon('ArrowUpNarrowWide', GLYPHS.ArrowUpNarrowWide)
export const ArrowUpRight = /* @__PURE__ */ createIcon('ArrowUpRight', GLYPHS.ArrowUpRight)
export const ArrowsInLineHorizontal = /* @__PURE__ */ createIcon('ArrowsInLineHorizontal', GLYPHS.ArrowsInLineHorizontal)
export const ArrowsOutLineHorizontal = /* @__PURE__ */ createIcon('ArrowsOutLineHorizontal', GLYPHS.ArrowsOutLineHorizontal)
export const Article = /* @__PURE__ */ createIcon('Article', GLYPHS.Article)
export const AttachFile = /* @__PURE__ */ createIcon('AttachFile', GLYPHS.AttachFile)
export const Backspace = /* @__PURE__ */ createIcon('Backspace', GLYPHS.Backspace)
export const BadgeCheck = /* @__PURE__ */ createIcon('BadgeCheck', GLYPHS.BadgeCheck)
export const Ban = /* @__PURE__ */ createIcon('Ban', GLYPHS.Ban)
export const Bell = /* @__PURE__ */ createIcon('Bell', GLYPHS.Bell)
export const BookDownload = /* @__PURE__ */ createIcon('BookDownload', GLYPHS.BookDownload)
export const BookOpen = /* @__PURE__ */ createIcon('BookOpen', GLYPHS.BookOpen)
export const BookOpenCheck = /* @__PURE__ */ createIcon('BookOpenCheck', GLYPHS.BookOpenCheck)
export const BookOpenText = /* @__PURE__ */ createIcon('BookOpenText', GLYPHS.BookOpenText)
export const Bookmark = /* @__PURE__ */ createIcon('Bookmark', GLYPHS.Bookmark)
export const BookSearch = /* @__PURE__ */ createIcon('BookSearch', GLYPHS.BookSearch)
export const Bot = /* @__PURE__ */ createIcon('Bot', GLYPHS.Bot)
export const Boxes = /* @__PURE__ */ createIcon('Boxes', GLYPHS.Boxes)
export const Braces = /* @__PURE__ */ createIcon('Braces', GLYPHS.Braces)
export const Brain = /* @__PURE__ */ createIcon('Brain', GLYPHS.Brain)
export const Bug = /* @__PURE__ */ createIcon('Bug', GLYPHS.Bug)
export const CalendarCheck = /* @__PURE__ */ createIcon('CalendarCheck', GLYPHS.CalendarCheck)
export const Camera = /* @__PURE__ */ createIcon('Camera', GLYPHS.Camera)
export const Chart = /* @__PURE__ */ createIcon('Chart', GLYPHS.Chart)
export const ChartAnalysis = /* @__PURE__ */ createIcon('ChartAnalysis', GLYPHS.ChartAnalysis)
export const Chat01 = /* @__PURE__ */ createIcon('Chat01', GLYPHS.Chat01)
export const ChatAdd = /* @__PURE__ */ createIcon('ChatAdd', GLYPHS.ChatAdd)
export const Chats = /* @__PURE__ */ createIcon('Chats', GLYPHS.Chats)
export const Check = /* @__PURE__ */ createIcon('Check', GLYPHS.Check)
export const CheckCircle2 = /* @__PURE__ */ createIcon('CheckCircle2', GLYPHS.CheckCircle2)
export const CheckSquareOffset = /* @__PURE__ */ createIcon('CheckSquareOffset', GLYPHS.CheckSquareOffset)
export const ChevronDown = /* @__PURE__ */ createIcon('ChevronDown', GLYPHS.ChevronDown)
export const ChevronLeft = /* @__PURE__ */ createIcon('ChevronLeft', GLYPHS.ChevronLeft)
export const ChevronRight = /* @__PURE__ */ createIcon('ChevronRight', GLYPHS.ChevronRight)
export const ChevronUp = /* @__PURE__ */ createIcon('ChevronUp', GLYPHS.ChevronUp)
export const ChevronsDownUp = /* @__PURE__ */ createIcon('ChevronsDownUp', GLYPHS.ChevronsDownUp)
export const ChevronsUpDown = /* @__PURE__ */ createIcon('ChevronsUpDown', GLYPHS.ChevronsUpDown)
export const Circle = /* @__PURE__ */ createIcon('Circle', GLYPHS.Circle)
export const CircleAlert = /* @__PURE__ */ createIcon('CircleAlert', GLYPHS.CircleAlert)
export const CircleCheck = /* @__PURE__ */ createIcon('CircleCheck', GLYPHS.CircleCheck)
export const CircleDashed = /* @__PURE__ */ createIcon('CircleDashed', GLYPHS.CircleDashed)
export const CircleHelp = /* @__PURE__ */ createIcon('CircleHelp', GLYPHS.CircleHelp)
export const CircleOff = /* @__PURE__ */ createIcon('CircleOff', GLYPHS.CircleOff)
export const CircleX = /* @__PURE__ */ createIcon('CircleX', GLYPHS.CircleX)
export const Clock = /* @__PURE__ */ createIcon('Clock', GLYPHS.Clock)
export const Clock3 = /* @__PURE__ */ createIcon('Clock3', GLYPHS.Clock3)
export const CloudDownload = /* @__PURE__ */ createIcon('CloudDownload', GLYPHS.CloudDownload)
export const Codesandbox = /* @__PURE__ */ createIcon('Codesandbox', GLYPHS.Codesandbox)
export const Columns3Cog = /* @__PURE__ */ createIcon('Columns3Cog', GLYPHS.Columns3Cog)
export const Command = /* @__PURE__ */ createIcon('Command', GLYPHS.Command)
export const CommandLine = /* @__PURE__ */ createIcon('CommandLine', GLYPHS.CommandLine)
export const Compass = /* @__PURE__ */ createIcon('Compass', GLYPHS.Compass)
export const Control = /* @__PURE__ */ createIcon('Control', GLYPHS.Control)
export const CoPresent = /* @__PURE__ */ createIcon('CoPresent', GLYPHS.CoPresent)
export const Copy = /* @__PURE__ */ createIcon('Copy', GLYPHS.Copy)
export const Dashboard = /* @__PURE__ */ createIcon('Dashboard', GLYPHS.Dashboard)
export const Database = /* @__PURE__ */ createIcon('Database', GLYPHS.Database)
export const Diff = /* @__PURE__ */ createIcon('Diff', GLYPHS.Diff)
export const DiffPlusMinus = /* @__PURE__ */ createIcon('DiffPlusMinus', GLYPHS.DiffPlusMinus)
export const DiffSideBySide = /* @__PURE__ */ createIcon('DiffSideBySide', GLYPHS.DiffSideBySide)
export const DiffStacked = /* @__PURE__ */ createIcon('DiffStacked', GLYPHS.DiffStacked)
export const Download = /* @__PURE__ */ createIcon('Download', GLYPHS.Download)
export const Edit02 = /* @__PURE__ */ createIcon('Edit02', GLYPHS.Edit02)
export const ExternalLink = /* @__PURE__ */ createIcon('ExternalLink', GLYPHS.ExternalLink)
export const Eye = /* @__PURE__ */ createIcon('Eye', GLYPHS.Eye)
export const EyeOff = /* @__PURE__ */ createIcon('EyeOff', GLYPHS.EyeOff)
export const FileCode2 = /* @__PURE__ */ createIcon('FileCode2', GLYPHS.FileCode2)
export const FileDiff = /* @__PURE__ */ createIcon('FileDiff', GLYPHS.FileDiff)
export const FilePen = /* @__PURE__ */ createIcon('FilePen', GLYPHS.FilePen)
export const FileHistory = /* @__PURE__ */ createIcon('FileHistory', GLYPHS.FileHistory)
export const FilePlus2 = /* @__PURE__ */ createIcon('FilePlus2', GLYPHS.FilePlus2)
export const FileSearch = /* @__PURE__ */ createIcon('FileSearch', GLYPHS.FileSearch)
export const FileSearch2 = /* @__PURE__ */ createIcon('FileSearch2', GLYPHS.FileSearch2)
export const FileText = /* @__PURE__ */ createIcon('FileText', GLYPHS.FileText)
export const FileX = /* @__PURE__ */ createIcon('FileX', GLYPHS.FileX)
export const FirstAidKit = /* @__PURE__ */ createIcon('FirstAidKit', GLYPHS.FirstAidKit)
export const Flask = /* @__PURE__ */ createIcon('Flask', GLYPHS.Flask)
export const FlowSquare = /* @__PURE__ */ createIcon('FlowSquare', GLYPHS.FlowSquare)
export const Focus = /* @__PURE__ */ createIcon('Focus', GLYPHS.Focus)
export const Folder = /* @__PURE__ */ createIcon('Folder', GLYPHS.Folder)
export const FolderInput = /* @__PURE__ */ createIcon('FolderInput', GLYPHS.FolderInput)
export const FolderKanban = /* @__PURE__ */ createIcon('FolderKanban', GLYPHS.FolderKanban)
export const FolderOpen = /* @__PURE__ */ createIcon('FolderOpen', GLYPHS.FolderOpen)
export const FolderPlus = /* @__PURE__ */ createIcon('FolderPlus', GLYPHS.FolderPlus)
export const FolderSearch = /* @__PURE__ */ createIcon('FolderSearch', GLYPHS.FolderSearch)
export const FolderTree = /* @__PURE__ */ createIcon('FolderTree', GLYPHS.FolderTree)
export const Gavel = /* @__PURE__ */ createIcon('Gavel', GLYPHS.Gavel)
export const Subagent = /* @__PURE__ */ createIcon('Subagent', GLYPHS.Subagent)
export const GitGraph = /* @__PURE__ */ createIcon('GitGraph', GLYPHS.GitGraph)
export const GitFork = /* @__PURE__ */ createIcon('GitFork', GLYPHS.GitFork)
export const GitPullRequest = /* @__PURE__ */ createIcon('GitPullRequest', GLYPHS.GitPullRequest)
export const Globe = /* @__PURE__ */ createIcon('Globe', GLYPHS.Globe)
export const Globe2 = /* @__PURE__ */ createIcon('Globe2', GLYPHS.Globe2)
export const Skills = /* @__PURE__ */ createIcon('Skills', GLYPHS.Skills)
export const SkillsMark = /* @__PURE__ */ createIcon('SkillsMark', GLYPHS.SkillsMark)
export const History = /* @__PURE__ */ createIcon('History', GLYPHS.History)
export const Home = /* @__PURE__ */ createIcon('Home', GLYPHS.Home)
export const Image = /* @__PURE__ */ createIcon('Image', GLYPHS.Image)
export const Inbox = /* @__PURE__ */ createIcon('Inbox', GLYPHS.Inbox)
export const Archive = /* @__PURE__ */ createIcon('Archive', GLYPHS.Archive)
export const ArchiveRestore = /* @__PURE__ */ createIcon('ArchiveRestore', GLYPHS.ArchiveRestore)
export const Hash = /* @__PURE__ */ createIcon('Hash', GLYPHS.Hash)
export const Hand = /* @__PURE__ */ createIcon('Hand', GLYPHS.Hand)
export const ListFilter = /* @__PURE__ */ createIcon('ListFilter', GLYPHS.ListFilter)
export const ImageIcon = /* @__PURE__ */ createIcon('ImageIcon', GLYPHS.ImageIcon)
export const ImagePlus = /* @__PURE__ */ createIcon('ImagePlus', GLYPHS.ImagePlus)
export const Info = /* @__PURE__ */ createIcon('Info', GLYPHS.Info)
export const InstallingUpdates = /* @__PURE__ */ createIcon('InstallingUpdates', GLYPHS.InstallingUpdates)
export const Keyboard = /* @__PURE__ */ createIcon('Keyboard', GLYPHS.Keyboard)
export const KeyArrowLeft = /* @__PURE__ */ createIcon('KeyArrowLeft', GLYPHS.KeyArrowLeft)
export const KeyArrowRight = /* @__PURE__ */ createIcon('KeyArrowRight', GLYPHS.KeyArrowRight)
export const KeyArrowUp = /* @__PURE__ */ createIcon('KeyArrowUp', GLYPHS.KeyArrowUp)
export const KeyArrowDown = /* @__PURE__ */ createIcon('KeyArrowDown', GLYPHS.KeyArrowDown)
export const KeyRound = /* @__PURE__ */ createIcon('KeyRound', GLYPHS.KeyRound)
export const Layers = /* @__PURE__ */ createIcon('Layers', GLYPHS.Layers)
export const LicensePin = /* @__PURE__ */ createIcon('LicensePin', GLYPHS.LicensePin)
export const Lightbulb = /* @__PURE__ */ createIcon('Lightbulb', GLYPHS.Lightbulb)
export const Link2 = /* @__PURE__ */ createIcon('Link2', GLYPHS.Link2)
export const LinkBackward = /* @__PURE__ */ createIcon('LinkBackward', GLYPHS.LinkBackward)
export const LinkForward = /* @__PURE__ */ createIcon('LinkForward', GLYPHS.LinkForward)
export const LinkSimple = /* @__PURE__ */ createIcon('LinkSimple', GLYPHS.LinkSimple)
export const ListChecks = /* @__PURE__ */ createIcon('ListChecks', GLYPHS.ListChecks)
export const ListIndentIncrease = /* @__PURE__ */ createIcon('ListIndentIncrease', GLYPHS.ListIndentIncrease)
export const ListTodo = /* @__PURE__ */ createIcon('ListTodo', GLYPHS.ListTodo)
export const ListTree = /* @__PURE__ */ createIcon('ListTree', GLYPHS.ListTree)
export const Loader2 = /* @__PURE__ */ createIcon('Loader2', GLYPHS.Loader2)
export const LoaderCircle = /* @__PURE__ */ createIcon('LoaderCircle', GLYPHS.LoaderCircle)
export const LogOut = /* @__PURE__ */ createIcon('LogOut', GLYPHS.LogOut)
export const Maximize2 = /* @__PURE__ */ createIcon('Maximize2', GLYPHS.Maximize2)
export const Mcp = /* @__PURE__ */ createIcon('Mcp', GLYPHS.Mcp)
export const MessageCirclePlus = /* @__PURE__ */ createIcon('MessageCirclePlus', GLYPHS.MessageCirclePlus)
export const MessageMultiple = /* @__PURE__ */ createIcon('MessageMultiple', GLYPHS.MessageMultiple)
export const MessageIncoming = /* @__PURE__ */ createIcon('MessageIncoming', GLYPHS.MessageIncoming)
export const MessageOutgoing = /* @__PURE__ */ createIcon('MessageOutgoing', GLYPHS.MessageOutgoing)
export const MessageSquare = /* @__PURE__ */ createIcon('MessageSquare', GLYPHS.MessageSquare)
export const MessageSquareDashed = /* @__PURE__ */ createIcon('MessageSquareDashed', GLYPHS.MessageSquareDashed)
export const MessageSquarePlus = /* @__PURE__ */ createIcon('MessageSquarePlus', GLYPHS.MessageSquarePlus)
export const MessageSquareText = /* @__PURE__ */ createIcon('MessageSquareText', GLYPHS.MessageSquareText)
export const Minimize2 = /* @__PURE__ */ createIcon('Minimize2', GLYPHS.Minimize2)
export const Minus = /* @__PURE__ */ createIcon('Minus', GLYPHS.Minus)
export const Monitor = /* @__PURE__ */ createIcon('Monitor', GLYPHS.Monitor)
export const Moon = /* @__PURE__ */ createIcon('Moon', GLYPHS.Moon)
export const MoreHorizontal = /* @__PURE__ */ createIcon('MoreHorizontal', GLYPHS.MoreHorizontal)
export const MoreVertical = /* @__PURE__ */ createIcon('MoreVertical', GLYPHS.MoreVertical)
export const MousePointer2 = /* @__PURE__ */ createIcon('MousePointer2', GLYPHS.MousePointer2)
export const MousePointerClick = /* @__PURE__ */ createIcon('MousePointerClick', GLYPHS.MousePointerClick)
export const MusicNote = /* @__PURE__ */ createIcon('MusicNote', GLYPHS.MusicNote)
export const Navigation = /* @__PURE__ */ createIcon('Navigation', GLYPHS.Navigation)
export const Network = /* @__PURE__ */ createIcon('Network', GLYPHS.Network)
export const Option = /* @__PURE__ */ createIcon('Option', GLYPHS.Option)
export const Palette = /* @__PURE__ */ createIcon('Palette', GLYPHS.Palette)
export const Printer = /* @__PURE__ */ createIcon('Printer', GLYPHS.Printer)
export const PanelLeftClose = /* @__PURE__ */ createIcon('PanelLeftClose', GLYPHS.PanelLeftClose)
export const PanelLeftOpen = /* @__PURE__ */ createIcon('PanelLeftOpen', GLYPHS.PanelLeftOpen)
export const PanelRightClose = /* @__PURE__ */ createIcon('PanelRightClose', GLYPHS.PanelRightClose)
export const PanelRightOpen = /* @__PURE__ */ createIcon('PanelRightOpen', GLYPHS.PanelRightOpen)
export const Paperclip = /* @__PURE__ */ createIcon('Paperclip', GLYPHS.Paperclip)
export const PenNib = /* @__PURE__ */ createIcon('PenNib', GLYPHS.PenNib)
export const Pencil = /* @__PURE__ */ createIcon('Pencil', GLYPHS.Pencil)
export const PencilLine = /* @__PURE__ */ createIcon('PencilLine', GLYPHS.PencilLine)
export const PencilSparkles = /* @__PURE__ */ createIcon('PencilSparkles', GLYPHS.PencilSparkles)
export const Pause = /* @__PURE__ */ createIcon('Pause', GLYPHS.Pause)
export const Play = /* @__PURE__ */ createIcon('Play', GLYPHS.Play)
export const PiMark = /* @__PURE__ */ createIcon('PiMark', GLYPHS.PiMark)
export const Pin = /* @__PURE__ */ createIcon('Pin', GLYPHS.Pin)
export const PinLocation = /* @__PURE__ */ createIcon('PinLocation', GLYPHS.PinLocation)
export const PinOff = /* @__PURE__ */ createIcon('PinOff', GLYPHS.PinOff)
export const PictureInPicture2 = /* @__PURE__ */ createIcon('PictureInPicture2', GLYPHS.PictureInPicture2)
export const Plug = /* @__PURE__ */ createIcon('Plug', GLYPHS.Plug)
export const PlugZap = /* @__PURE__ */ createIcon('PlugZap', GLYPHS.PlugZap)
export const Plus = /* @__PURE__ */ createIcon('Plus', GLYPHS.Plus)
export const Power = /* @__PURE__ */ createIcon('Power', GLYPHS.Power)
export const Providers = /* @__PURE__ */ createIcon('Providers', GLYPHS.Providers)
export const Puzzle = /* @__PURE__ */ createIcon('Puzzle', GLYPHS.Puzzle)
export const QuillWrite = /* @__PURE__ */ createIcon('QuillWrite', GLYPHS.QuillWrite)
export const RefreshCw = /* @__PURE__ */ createIcon('RefreshCw', GLYPHS.RefreshCw)
export const Replace = /* @__PURE__ */ createIcon('Replace', GLYPHS.Replace)
export const RestoreConversation = /* @__PURE__ */ createIcon('RestoreConversation', GLYPHS.RestoreConversation)
export const RestoreFiles = /* @__PURE__ */ createIcon('RestoreFiles', GLYPHS.RestoreFiles)
export const RestoreFilesAndConversation = /* @__PURE__ */ createIcon('RestoreFilesAndConversation', GLYPHS.RestoreFilesAndConversation)
export const Rewind = /* @__PURE__ */ createIcon('Rewind', GLYPHS.Rewind)
export const RotateCcw = /* @__PURE__ */ createIcon('RotateCcw', GLYPHS.RotateCcw)
export const Safari = /* @__PURE__ */ createIcon('Safari', GLYPHS.Safari)
export const ScanSearch = /* @__PURE__ */ createIcon('ScanSearch', GLYPHS.ScanSearch)
export const ScanText = /* @__PURE__ */ createIcon('ScanText', GLYPHS.ScanText)
export const ScrollText = /* @__PURE__ */ createIcon('ScrollText', GLYPHS.ScrollText)
export const Search = /* @__PURE__ */ createIcon('Search', GLYPHS.Search)
export const SearchCode = /* @__PURE__ */ createIcon('SearchCode', GLYPHS.SearchCode)
export const SearchX = /* @__PURE__ */ createIcon('SearchX', GLYPHS.SearchX)
export const Selection = /* @__PURE__ */ createIcon('Selection', GLYPHS.Selection)
export const Send = /* @__PURE__ */ createIcon('Send', GLYPHS.Send)
export const Settings = /* @__PURE__ */ createIcon('Settings', GLYPHS.Settings)
export const Smartphone = /* @__PURE__ */ createIcon('Smartphone', GLYPHS.Smartphone)
export const Settings2 = /* @__PURE__ */ createIcon('Settings2', GLYPHS.Settings2)
export const Shapes = /* @__PURE__ */ createIcon('Shapes', GLYPHS.Shapes)
export const ShieldCheck = /* @__PURE__ */ createIcon('ShieldCheck', GLYPHS.ShieldCheck)
export const FileShield = /* @__PURE__ */ createIcon('FileShield', GLYPHS.FileShield)
export const SideChat = /* @__PURE__ */ createIcon('SideChat', GLYPHS.SideChat)
export const Shift = /* @__PURE__ */ createIcon('Shift', GLYPHS.Shift)
export const NotebookPen = /* @__PURE__ */ createIcon('NotebookPen', GLYPHS.NotebookPen)
export const Notifications = /* @__PURE__ */ createIcon('Notifications', GLYPHS.Notifications)
export const Sparkles = /* @__PURE__ */ createIcon('Sparkles', GLYPHS.Sparkles)
export const SourceCodeCircle = /* @__PURE__ */ createIcon('SourceCodeCircle', GLYPHS.SourceCodeCircle)
export const SourceCode = /* @__PURE__ */ createIcon('SourceCode', GLYPHS.SourceCode)
export const Square = /* @__PURE__ */ createIcon('Square', GLYPHS.Square)
export const SquareArrowOutUpRight = /* @__PURE__ */ createIcon('SquareArrowOutUpRight', GLYPHS.SquareArrowOutUpRight)
export const SquareDot = /* @__PURE__ */ createIcon('SquareDot', GLYPHS.SquareDot)
export const SquareFunction = /* @__PURE__ */ createIcon('SquareFunction', GLYPHS.SquareFunction)
export const SquarePlus = /* @__PURE__ */ createIcon('SquarePlus', GLYPHS.SquarePlus)
export const SquareTerminal = /* @__PURE__ */ createIcon('SquareTerminal', GLYPHS.SquareTerminal)
export const StepForward = /* @__PURE__ */ createIcon('StepForward', GLYPHS.StepForward)
export const Stamp = /* @__PURE__ */ createIcon('Stamp', GLYPHS.Stamp)
export const Stethoscope = /* @__PURE__ */ createIcon('Stethoscope', GLYPHS.Stethoscope)
export const StickyNotePlus = /* @__PURE__ */ createIcon('StickyNotePlus', GLYPHS.StickyNotePlus)
export const Subtitle = /* @__PURE__ */ createIcon('Subtitle', GLYPHS.Subtitle)
export const Sun = /* @__PURE__ */ createIcon('Sun', GLYPHS.Sun)
export const Target = /* @__PURE__ */ createIcon('Target', GLYPHS.Target)
export const Terminal = /* @__PURE__ */ createIcon('Terminal', GLYPHS.Terminal)
export const TextAlignCenter = /* @__PURE__ */ createIcon('TextAlignCenter', GLYPHS.TextAlignCenter)
export const TextFont = /* @__PURE__ */ createIcon('TextFont', GLYPHS.TextFont)
export const TextSearch = /* @__PURE__ */ createIcon('TextSearch', GLYPHS.TextSearch)
export const Type = /* @__PURE__ */ createIcon('Type', GLYPHS.Type)
export const WrapText = /* @__PURE__ */ createIcon('WrapText', GLYPHS.WrapText)
export const ThumbsDown = /* @__PURE__ */ createIcon('ThumbsDown', GLYPHS.ThumbsDown)
export const ThumbsUp = /* @__PURE__ */ createIcon('ThumbsUp', GLYPHS.ThumbsUp)
export const Timer = /* @__PURE__ */ createIcon('Timer', GLYPHS.Timer)
export const Tools = /* @__PURE__ */ createIcon('Tools', GLYPHS.Tools)
export const Trash2 = /* @__PURE__ */ createIcon('Trash2', GLYPHS.Trash2)
export const Undo2 = /* @__PURE__ */ createIcon('Undo2', GLYPHS.Undo2)
export const Upload = /* @__PURE__ */ createIcon('Upload', GLYPHS.Upload)
export const User = /* @__PURE__ */ createIcon('User', GLYPHS.User)
export const UserEdit = /* @__PURE__ */ createIcon('UserEdit', GLYPHS.UserEdit)
export const UserRoundArrowLeft = /* @__PURE__ */ createIcon('UserRoundArrowLeft', GLYPHS.UserRoundArrowLeft)
export const Volume2 = /* @__PURE__ */ createIcon('Volume2', GLYPHS.Volume2)
export const VolumeX = /* @__PURE__ */ createIcon('VolumeX', GLYPHS.VolumeX)
export const WandSparkles = /* @__PURE__ */ createIcon('WandSparkles', GLYPHS.WandSparkles)
export const Waypoints = /* @__PURE__ */ createIcon('Waypoints', GLYPHS.Waypoints)
export const Wrench = /* @__PURE__ */ createIcon('Wrench', GLYPHS.Wrench)
export const X = /* @__PURE__ */ createIcon('X', GLYPHS.X)
export const XCircle = /* @__PURE__ */ createIcon('XCircle', GLYPHS.XCircle)
export const XSquare = /* @__PURE__ */ createIcon('XSquare', GLYPHS.XSquare)
export const Zap = /* @__PURE__ */ createIcon('Zap', GLYPHS.Zap)
export const ZoomIn = /* @__PURE__ */ createIcon('ZoomIn', GLYPHS.ZoomIn)
export const ZoomOut = /* @__PURE__ */ createIcon('ZoomOut', GLYPHS.ZoomOut)
