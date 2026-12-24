import { createElement, forwardRef, type ForwardRefExoticComponent, type RefAttributes, type SVGProps } from 'react'
import * as Lucide from 'lucide'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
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
  BookDownloadIcon,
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
  CodeSquareIcon,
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
  FileCheckIcon,
  FileClockIcon,
  FileCodeIcon,
  FileDiffIcon,
  FileEmpty02Icon,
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
  FolderRemoveIcon,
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
  HourglassIcon,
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
  ListIcon,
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
  UserMultipleIcon,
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
  RiFileCheckLine,
  RiFileCloseLine,
  RiFileCodeLine,
  RiFileCopyLine,
  RiFileDownloadLine,
  RiFileEditLine,
  RiFileHistoryLine,
  RiFileLine,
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
  RiFolderCloseLine,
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
  RiHourglassLine,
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
  RiListUnordered,
  RiListView,
  RiLoader3Line,
  RiLoader4Line,
  RiLogoutBoxLine,
  RiMagicLine,
  RiMarkdownLine,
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
import { iconFamily, pithCut } from './icon-family'
import { UI_ICON_SIZE, UI_ICON_STROKE } from './icon-metrics'
import {
  DiffArtwork, DiffSideBySideRoundedArtwork, DiffSideBySideSquareArtwork, DiffStackedRoundedArtwork, DiffStackedSquareArtwork,
  McpSquareArtwork,
  PiMarkArtwork, PinArtwork, PinOffArtwork, restoreSquareArtwork, SquareDotArtwork,
  type AppArtworkComponent
} from './app-artwork'
import { KEYCAP_ARTWORK } from './keycap-artwork'
import { createContourGlyphs } from './pith-contour'
import { createMinimalGlyphs } from './pith-minimal'
import { createDshGlyphs } from './dsh-icons'
import { createFacetGlyphs } from './pith-facet'
import type { PithGlyph } from './pith-glyph'
import { TABLER_OUTLINE, type OutlineArtwork } from './tabler-outline'

/**
 * App and beUI glyphs use native 24-unit outlines through stable names.
 * Pith Facet is the default. Build flags retain the other packs.
 */
export type IconProps = Omit<SVGProps<SVGSVGElement>, 'ref' | 'size' | 'strokeWidth'> & {
  size?: number | string
  strokeWidth?: number
  absoluteStrokeWidth?: boolean
}
export type IconComponent = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>

type StyledGlyph = {
  // Missing Remix drawings fall back to Hugeicons.
  remix: RemixiconComponentType | AppArtworkComponent | null
  lucide: Lucide.IconNode
  tabler: keyof typeof TABLER_OUTLINE
  hugeicons: IconSvgElement | AppArtworkComponent
}
type Glyph = StyledGlyph | { keycap: IconSvgElement } | { brand: AppArtworkComponent }

const OUTLINE_STROKE_WIDTH = 2
export { iconFamily }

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

const warningTriangle = { remix: RiAlertLine, lucide: Lucide.TriangleAlert, tabler: 'alert-triangle', hugeicons: Alert01Icon } satisfies StyledGlyph
const prohibited = { remix: RiProhibitedLine, lucide: Lucide.Ban, tabler: 'ban', hugeicons: BanIcon } satisfies StyledGlyph
const fileTextGlyph = { remix: RiFileTextLine, lucide: Lucide.FileText, tabler: 'file-text', hugeicons: FileTextIcon } satisfies StyledGlyph

/** Choose recognizable silhouettes at chrome sizes. */
const GLYPHS = {
  AlertCircle: { remix: RiErrorWarningLine, lucide: Lucide.CircleExclamationPoint, tabler: 'alert-circle', hugeicons: AlertCircleIcon },
  AlertTriangle: warningTriangle,
  FullAccess: warningTriangle,
  Anonymous: { remix: RiRobot2Line, lucide: Lucide.HatGlasses, tabler: 'spy', hugeicons: AnonymousIcon },
  Appearance: { remix: RiDrawLine, lucide: Lucide.Paintbrush, tabler: 'brush', hugeicons: PaletteIcon },
  ArrowBigRightDash: { remix: RiArrowRightLine, lucide: Lucide.ArrowBigRightDash, tabler: 'arrow-big-right-lines', hugeicons: ArrowBigRightDashIcon },
  ArrowDown: { remix: RiArrowDownLine, lucide: Lucide.ArrowDown, tabler: 'arrow-down', hugeicons: ArrowDown02Icon },
  ArrowDownToLine: { remix: RiDownload2Line, lucide: Lucide.ArrowDownToLine, tabler: 'arrow-bar-to-down', hugeicons: ArrowDownToLineIcon },
  ArrowDownUp: { remix: RiArrowUpDownLine, lucide: Lucide.ArrowDownUp, tabler: 'arrows-up-down', hugeicons: ArrowUpDownIcon },
  ArrowDownWideNarrow: { remix: RiSortDesc, lucide: Lucide.ArrowDownWideNarrow, tabler: 'sort-descending', hugeicons: ArrowDownWideNarrowIcon },
  ArrowLeft: { remix: RiArrowLeftLine, lucide: Lucide.ArrowLeft, tabler: 'arrow-left', hugeicons: ArrowLeft02Icon },
  ArrowLeftFromLine: { remix: RiLogoutBoxLine, lucide: Lucide.ArrowLeftFromLine, tabler: 'arrow-bar-left', hugeicons: LinkBackwardIcon },
  ArrowRight: { remix: RiArrowRightLine, lucide: Lucide.ArrowRight, tabler: 'arrow-right', hugeicons: ArrowRight02Icon },
  ArrowUp: { remix: RiArrowUpLine, lucide: Lucide.ArrowUp, tabler: 'arrow-up', hugeicons: ArrowUp02Icon },
  ArrowUpFromLine: { remix: RiUpload2Line, lucide: Lucide.ArrowUpFromLine, tabler: 'arrow-bar-up', hugeicons: ArrowUpFromLineIcon },
  ArrowUpNarrowWide: { remix: RiSortAsc, lucide: Lucide.ArrowUpNarrowWide, tabler: 'sort-ascending', hugeicons: ArrowUpNarrowWideIcon },
  ArrowUpRight: { remix: RiArrowRightUpLine, lucide: Lucide.ArrowUpRight, tabler: 'arrow-up-right', hugeicons: ArrowUpRight01Icon },
  ArrowsInLineHorizontal: { remix: RiContractLeftRightLine, lucide: Lucide.FoldHorizontal, tabler: 'arrows-minimize', hugeicons: FoldHorizontalIcon },
  ArrowsOutLineHorizontal: { remix: RiExpandLeftRightLine, lucide: Lucide.UnfoldHorizontal, tabler: 'arrows-horizontal', hugeicons: UnfoldHorizontalIcon },
  Article: { remix: RiArticleLine, lucide: Lucide.Newspaper, tabler: 'news', hugeicons: NewspaperIcon },
  Archive: { remix: RiArchive2Line, lucide: Lucide.Archive, tabler: 'archive', hugeicons: FolderArchiveIcon },
  ArchiveRestore: { remix: RiInboxUnarchiveLine, lucide: Lucide.ArchiveRestore, tabler: 'restore', hugeicons: Unarchive03Icon },
  // Reference a previewed file into the composer draft.
  AttachFile: { remix: RiAttachmentLine, lucide: Lucide.Paperclip, tabler: 'paperclip', hugeicons: Attachment01Icon },
  Hash: { remix: RiHashtag, lucide: Lucide.Hash, tabler: 'hash', hugeicons: HashIcon },
  // The sandbox modes: hands off the filesystem, allowed to edit the workspace.
  Hand: { remix: RiHand, lucide: Lucide.Hand, tabler: 'hand-stop', hugeicons: HandIcon },
  UserEdit: { remix: RiFileEditLine, lucide: Lucide.UserRoundPen, tabler: 'user-edit', hugeicons: UserEdit01Icon },
  ListFilter: { remix: RiFilter3Line, lucide: Lucide.ListFilter, tabler: 'filter', hugeicons: ListFilterIcon },
  Backspace: { keycap: KEYCAP_ARTWORK.Backspace },
  BadgeCheck: { remix: RiVerifiedBadgeLine, lucide: Lucide.BadgeCheck, tabler: 'rosette-discount-check', hugeicons: BadgeCheckIcon },
  Ban: prohibited,
  Stop: prohibited,
  Bell: { remix: RiNotification3Line, lucide: Lucide.Bell, tabler: 'bell', hugeicons: BellIcon },
  BookDownload: { remix: RiFileDownloadLine, lucide: Lucide.BookDown, tabler: 'book-download', hugeicons: BookDownloadIcon },
  BookOpen: { remix: RiFileLine, lucide: Lucide.File, tabler: 'file', hugeicons: FileEmpty02Icon },
  BookOpenCheck: { remix: RiFileCheckLine, lucide: Lucide.FileCheck, tabler: 'file-check', hugeicons: FileCheckIcon },
  BookOpenText: fileTextGlyph,
  Bug: { remix: RiBug2Line, lucide: Lucide.Bug, tabler: 'bug', hugeicons: BugIcon },
  Bookmark: { remix: RiBookmark3Line, lucide: Lucide.Bookmark, tabler: 'bookmark', hugeicons: Bookmark01Icon },
  BookSearch: { remix: RiFileSearchLine, lucide: Lucide.BookSearch, tabler: 'book-2', hugeicons: BookSearchIcon },
  Bot: { remix: RiRobot2Line, lucide: Lucide.Bot, tabler: 'spy', hugeicons: AnonymousIcon },
  Boxes: { remix: RiBox3Line, lucide: Lucide.Boxes, tabler: 'packages', hugeicons: BoxesIcon },
  Braces: { remix: RiBracesLine, lucide: Lucide.Braces, tabler: 'braces', hugeicons: BracesIcon },
  Brain: { remix: RiBrainLine, lucide: Lucide.Brain, tabler: 'brain', hugeicons: Brain03Icon },
  CalendarCheck: { remix: RiCalendarCheckLine, lucide: Lucide.CalendarCheck, tabler: 'calendar-check', hugeicons: TimeScheduleIcon },
  Camera: { remix: RiCameraLine, lucide: Lucide.Camera, tabler: 'camera', hugeicons: CameraIcon },
  Chart: { remix: RiBarChartBoxLine, lucide: Lucide.ChartColumnIncreasing, tabler: 'chart-bar', hugeicons: Analytics03Icon },
  ChartAnalysis: { remix: RiBarChartBoxLine, lucide: Lucide.ChartNoAxesCombined, tabler: 'chart-line', hugeicons: ChartAnalysisIcon },
  Chat01: { remix: RiChat4Line, lucide: Lucide.MessageCircle, tabler: 'message', hugeicons: Chatting01Icon },
  ChatAdd: { remix: RiChatNewLine, lucide: Lucide.MessageCirclePlus, tabler: 'message-circle-plus', hugeicons: MessengerIcon },
  Chats: { remix: RiChat4Line, lucide: Lucide.MessagesCircle, tabler: 'message', hugeicons: AnonymousIcon },
  Check: { remix: RiCheckLine, lucide: Lucide.Check, tabler: 'check', hugeicons: CheckIcon },
  CheckCircle2: { remix: RiCheckboxCircleLine, lucide: Lucide.CircleCheckBig, tabler: 'circle-check', hugeicons: CheckmarkCircle02Icon },
  CheckSquareOffset: { remix: RiCheckboxLine, lucide: Lucide.SquareCheckBig, tabler: 'square-check', hugeicons: CircleCheckIcon },
  ChevronDown: { remix: RiArrowDownSLine, lucide: Lucide.ChevronDown, tabler: 'chevron-down', hugeicons: ChevronDownIcon },
  ChevronLeft: { remix: RiArrowLeftSLine, lucide: Lucide.ChevronLeft, tabler: 'chevron-left', hugeicons: ChevronLeftIcon },
  ChevronRight: { remix: RiArrowRightSLine, lucide: Lucide.ChevronRight, tabler: 'chevron-right', hugeicons: ChevronRightIcon },
  ChevronUp: { remix: RiArrowUpSLine, lucide: Lucide.ChevronUp, tabler: 'chevron-up', hugeicons: ChevronUpIcon },
  ChevronsDownUp: { remix: RiContractUpDownLine, lucide: Lucide.ChevronsDownUp, tabler: 'chevrons-up', hugeicons: ChevronsDownUpIcon },
  ChevronsUpDown: { remix: RiExpandUpDownLine, lucide: Lucide.ChevronsUpDown, tabler: 'selector', hugeicons: UnfoldMoreIcon },
  Circle: { remix: RiCheckboxBlankCircleLine, lucide: Lucide.Circle, tabler: 'circle', hugeicons: CircleIcon },
  CircleAlert: { remix: RiErrorWarningLine, lucide: Lucide.CircleExclamationPoint, tabler: 'alert-circle', hugeicons: AlertCircleIcon },
  CircleCheck: { remix: RiCheckboxCircleLine, lucide: Lucide.CircleCheck, tabler: 'circle-check', hugeicons: CheckmarkCircle02Icon },
  CircleDashed: { remix: RiLoader3Line, lucide: Lucide.CircleDashed, tabler: 'circle-dashed', hugeicons: CircleDashedIcon },
  CircleHelp: { remix: RiQuestionLine, lucide: Lucide.CircleQuestionMark, tabler: 'help-circle', hugeicons: HelpCircleIcon },
  CircleOff: { remix: RiProhibitedLine, lucide: Lucide.CircleOff, tabler: 'circle-off', hugeicons: CircleOffIcon },
  CircleX: { remix: RiCloseCircleLine, lucide: Lucide.CircleX, tabler: 'circle-x', hugeicons: CancelCircleIcon },
  Clock: { remix: RiTimeLine, lucide: Lucide.Clock, tabler: 'clock', hugeicons: Clock01Icon },
  Clock3: { remix: RiTimeLine, lucide: Lucide.Clock3, tabler: 'clock-hour-3', hugeicons: Clock03Icon },
  CloudDownload: { remix: RiDownloadCloud2Line, lucide: Lucide.CloudDownload, tabler: 'cloud-download', hugeicons: CloudDownloadIcon },
  Codesandbox: { remix: RiBox3Line, lucide: Lucide.Box, tabler: 'brand-codesandbox', hugeicons: CodesandboxIcon },
  Columns3Cog: { remix: RiLayoutColumnLine, lucide: Lucide.Columns3Cog, tabler: 'columns-3', hugeicons: Columns3CogIcon },
  Command: { keycap: KEYCAP_ARTWORK.Command },
  CommandLine: { remix: RiTerminalBoxLine, lucide: Lucide.SquareTerminal, tabler: 'terminal-2', hugeicons: SourceCodeCircleIcon },
  Compass: { remix: RiCompass3Line, lucide: Lucide.Compass, tabler: 'compass', hugeicons: CompassIcon },
  Control: { keycap: KEYCAP_ARTWORK.Control },
  CoPresent: { remix: RiPresentationLine, lucide: Lucide.Presentation, tabler: 'presentation', hugeicons: CoPresentIcon },
  Copy: { remix: RiFileCopyLine, lucide: Lucide.Copy, tabler: 'copy', hugeicons: Copy01Icon },
  CopyMarkdown: { remix: RiMarkdownLine, lucide: Lucide.SquareCode, tabler: 'markdown', hugeicons: CodeSquareIcon },
  Dashboard: { remix: RiDashboardLine, lucide: Lucide.LayoutDashboard, tabler: 'layout-dashboard', hugeicons: LayoutDashboardIcon },
  Database: { remix: RiDatabase2Line, lucide: Lucide.Database, tabler: 'database', hugeicons: DatabaseIcon },
  // The navigation rail, room title bar and room rows share one discussion mark.
  Discuss: { remix: RiGroupLine, lucide: Lucide.UsersRoundCollaboration, tabler: 'users-group', hugeicons: UserMultipleIcon },
  Diff: { remix: DiffArtwork, lucide: Lucide.Diff, tabler: 'file-diff', hugeicons: DiffIcon },
  DiffPlusMinus: { remix: DiffArtwork, lucide: Lucide.Diff, tabler: 'plus-minus', hugeicons: PlusMinus02Icon },
  DiffSideBySide: { remix: DiffSideBySideSquareArtwork, lucide: Lucide.Columns2, tabler: 'columns-2', hugeicons: DiffSideBySideRoundedArtwork },
  DiffStacked: { remix: DiffStackedSquareArtwork, lucide: Lucide.Rows2, tabler: 'layout-rows', hugeicons: DiffStackedRoundedArtwork },
  Download: { remix: RiDownloadLine, lucide: Lucide.Download, tabler: 'download', hugeicons: Download01Icon },
  Edit02: { remix: RiEditBoxLine, lucide: Lucide.SquarePen, tabler: 'edit-circle', hugeicons: Edit02Icon },
  ExternalLink: { remix: RiArrowRightUpBoxLine, lucide: Lucide.ExternalLink, tabler: 'external-link', hugeicons: SquareArrowUpRightIcon },
  Eye: { remix: RiEyeLine, lucide: Lucide.Eye, tabler: 'eye', hugeicons: EyeIcon },
  EyeOff: { remix: RiEyeOffLine, lucide: Lucide.EyeOff, tabler: 'eye-off', hugeicons: EyeOffIcon },
  FileCode2: { remix: RiFileCodeLine, lucide: Lucide.FileCodeCorner, tabler: 'file-code', hugeicons: FileCodeIcon },
  FileDiff: { remix: DiffArtwork, lucide: Lucide.FileDiff, tabler: 'file-diff', hugeicons: FileDiffIcon },
  FileHistory: { remix: RiFileHistoryLine, lucide: Lucide.FileClock, tabler: 'file-time', hugeicons: FileClockIcon },
  FilePen: { remix: RiFileEditLine, lucide: Lucide.FilePen, tabler: 'file-pencil', hugeicons: FilePenIcon },
  FilePlus2: { remix: RiFileAddLine, lucide: Lucide.FilePlusCorner, tabler: 'file-plus', hugeicons: FileAddIcon },
  FileSearch: { remix: RiFileSearchLine, lucide: Lucide.FileSearch, tabler: 'file-search', hugeicons: FileSearchIcon },
  FileSearch2: { remix: RiFileSearchLine, lucide: Lucide.FileSearchCorner, tabler: 'file-search', hugeicons: FileSearchCornerIcon },
  FileText: fileTextGlyph,
  FileX: { remix: RiFileCloseLine, lucide: Lucide.FileX, tabler: 'file-x', hugeicons: FileXIcon },
  FirstAidKit: { remix: RiFirstAidKitLine, lucide: Lucide.BriefcaseMedical, tabler: 'first-aid-kit', hugeicons: FirstAidKitIcon },
  Flask: { remix: RiFlaskLine, lucide: Lucide.FlaskConical, tabler: 'flask', hugeicons: FlaskConicalIcon },
  FlowSquare: { remix: RiFlowChart, lucide: Lucide.Workflow, tabler: 'hierarchy-2', hugeicons: FlowSquareIcon },
  Focus: { remix: RiFocus3Line, lucide: Lucide.Focus, tabler: 'focus', hugeicons: FocusIcon },
  Folder: { remix: RiFolder3Line, lucide: Lucide.Folder, tabler: 'folder', hugeicons: Folder01Icon },
  FolderInput: { remix: RiFolderTransferLine, lucide: Lucide.FolderInput, tabler: 'folder-down', hugeicons: FolderAddIcon },
  FolderKanban: { remix: RiFolderChartLine, lucide: Lucide.FolderKanban, tabler: 'folder-cog', hugeicons: FolderKanbanIcon },
  FolderOpen: { remix: RiFolder2Line, lucide: Lucide.FolderOpen, tabler: 'folder-open', hugeicons: Folder02Icon },
  FolderPlus: { remix: RiFolderAddLine, lucide: Lucide.FolderPlus, tabler: 'folder-plus', hugeicons: FolderPlusIcon },
  FolderSearch: { remix: RiFolderInfoLine, lucide: Lucide.FolderSearch, tabler: 'folder-search', hugeicons: FolderSearchIcon },
  FolderTree: { remix: RiListView, lucide: Lucide.FolderTree, tabler: 'sitemap', hugeicons: FolderTreeIcon },
  FolderX: { remix: RiFolderCloseLine, lucide: Lucide.FolderX, tabler: 'folder-x', hugeicons: FolderRemoveIcon },
  Gavel: { remix: RiHammerLine, lucide: Lucide.Gavel, tabler: 'gavel', hugeicons: GavelIcon },
  Subagent: { remix: RiGroupLine, lucide: Lucide.UsersRound, tabler: 'users', hugeicons: CrowdfundingIcon },
  GitFork: { remix: RiGitBranchLine, lucide: Lucide.GitFork, tabler: 'git-fork', hugeicons: GitForkIcon },
  GitGraph: { remix: RiGitMergeLine, lucide: Lucide.GitGraph, tabler: 'git-merge', hugeicons: GitMergeIcon },
  GitPullRequest: { remix: RiGitPullRequestLine, lucide: Lucide.GitPullRequest, tabler: 'git-pull-request', hugeicons: GitPullRequestIcon },
  Globe: { remix: RiChromeLine, lucide: Lucide.Globe, tabler: 'brand-chrome', hugeicons: GlobalIcon },
  Globe2: { remix: RiChromeLine, lucide: Lucide.Earth, tabler: 'world', hugeicons: GlobalIcon },
  Skills: { remix: RiGraduationCapLine, lucide: Lucide.GraduationCap, tabler: 'basket-star', hugeicons: ArcherIcon },
  SkillsMark: { remix: RiRemixLine, lucide: Lucide.GraduationCap, tabler: 'basket-star', hugeicons: ArcherIcon },
  History: { remix: RiHistoryLine, lucide: Lucide.History, tabler: 'history', hugeicons: Clock02Icon },
  Home: { remix: RiHome4Line, lucide: Lucide.Home, tabler: 'home', hugeicons: Home03Icon },
  HourglassCog: { remix: RiHourglassLine, lucide: Lucide.HourglassCog, tabler: 'hourglass', hugeicons: HourglassIcon },
  Image: { remix: RiImage2Line, lucide: Lucide.Image, tabler: 'photo', hugeicons: Image03Icon },
  Inbox: { remix: RiInbox2Line, lucide: Lucide.Inbox, tabler: 'inbox', hugeicons: InboxIcon },
  ImageIcon: { remix: RiImage2Line, lucide: Lucide.Image, tabler: 'photo', hugeicons: Image03Icon },
  ImagePlus: { remix: RiImageAddLine, lucide: Lucide.ImagePlus, tabler: 'photo-plus', hugeicons: Image03Icon },
  Info: { remix: RiInformationLine, lucide: Lucide.Info, tabler: 'info-circle', hugeicons: InfoIcon },
  InstallingUpdates: { remix: RiDownloadCloud2Line, lucide: Lucide.HardDriveDownload, tabler: 'download', hugeicons: InstallingUpdatesIcon },
  Keyboard: { remix: RiKeyboardBoxLine, lucide: Lucide.Keyboard, tabler: 'keyboard', hugeicons: KeyboardIcon },
  KeyArrowLeft: { keycap: KEYCAP_ARTWORK.KeyArrowLeft },
  KeyArrowRight: { keycap: KEYCAP_ARTWORK.KeyArrowRight },
  KeyArrowUp: { keycap: KEYCAP_ARTWORK.KeyArrowUp },
  KeyArrowDown: { keycap: KEYCAP_ARTWORK.KeyArrowDown },
  KeyRound: { remix: RiKey2Line, lucide: Lucide.KeyRound, tabler: 'key', hugeicons: KeyRoundIcon },
  Layers: { remix: RiStackLine, lucide: Lucide.Layers, tabler: 'stack-2', hugeicons: LayersIcon },
  LicensePin: { remix: null, lucide: Lucide.Pin, tabler: 'pinned', hugeicons: LicensePinIcon },
  Lightbulb: { remix: RiLightbulbFlashLine, lucide: Lucide.Lightbulb, tabler: 'bulb', hugeicons: LightbulbIcon },
  Link2: { remix: RiLink, lucide: Lucide.Link2, tabler: 'link', hugeicons: Link02Icon },
  LinkBackward: { remix: LinkBackwardSquareArtwork, lucide: Lucide.Undo2, tabler: 'arrow-back-up', hugeicons: LinkBackwardIcon },
  LinkForward: { remix: null, lucide: Lucide.Redo2, tabler: 'arrow-forward-up', hugeicons: LinkForwardIcon },
  LinkSimple: { remix: RiLink, lucide: Lucide.Link2, tabler: 'link', hugeicons: Link02Icon },
  FlatList: { remix: RiListUnordered, lucide: Lucide.List, tabler: 'list-details', hugeicons: ListIcon },
  ListChecks: { remix: RiListCheck3, lucide: Lucide.ListChecks, tabler: 'list-check', hugeicons: ListChecksIcon },
  ListIndentIncrease: { remix: RiIndentIncrease, lucide: Lucide.ListIndentIncrease, tabler: 'indent-increase', hugeicons: ListIndentIncreaseIcon },
  ListTodo: { remix: RiTodoLine, lucide: Lucide.ListTodo, tabler: 'list-details', hugeicons: ListChecksIcon },
  ListTree: { remix: RiListView, lucide: Lucide.ListTree, tabler: 'sitemap', hugeicons: ListTreeIcon },
  Loader2: { remix: RiLoader4Line, lucide: Lucide.LoaderCircle, tabler: 'loader-2', hugeicons: LoaderCircleIcon },
  LoaderCircle: { remix: RiLoader4Line, lucide: Lucide.LoaderCircle, tabler: 'loader-2', hugeicons: LoaderCircleIcon },
  LogOut: { remix: RiLogoutBoxLine, lucide: Lucide.LogOut, tabler: 'logout', hugeicons: LogoutCircle01Icon },
  Maximize2: { remix: RiExpandDiagonalLine, lucide: Lucide.Maximize2, tabler: 'maximize', hugeicons: ArrowExpand01Icon },
  Mcp: { remix: McpSquareArtwork, lucide: Lucide.Plug, tabler: 'plug-connected', hugeicons: ConnectIcon },
  MessageCirclePlus: { remix: RiChatNewLine, lucide: Lucide.MessageCirclePlus, tabler: 'message-circle-plus', hugeicons: MessageCirclePlusIcon },
  MessageMultiple: { remix: RiChat4Line, lucide: Lucide.MessagesCircle, tabler: 'message', hugeicons: MessageMultiple02Icon },
  MessageIncoming: { remix: RiChatDownloadLine, lucide: Lucide.MessageSquareReply, tabler: 'message-reply', hugeicons: MailReceive02Icon },
  MessageOutgoing: { remix: RiChatUploadLine, lucide: Lucide.MessageSquareShare, tabler: 'message-share', hugeicons: MailReply02Icon },
  MessageSquare: { remix: RiChat4Line, lucide: Lucide.MessageSquare, tabler: 'message', hugeicons: MessageSquareIcon },
  MessageSquareDashed: { remix: RiChat4Line, lucide: Lucide.MessageSquareDot, tabler: 'message-dots', hugeicons: BubbleChatNotificationIcon },
  MessageSquarePlus: { remix: RiChatNewLine, lucide: Lucide.MessageSquarePlus, tabler: 'message-plus', hugeicons: AddCircleIcon },
  MessageSquareText: { remix: RiChat4Line, lucide: Lucide.MessageSquareText, tabler: 'message-2', hugeicons: MessageSquareTextIcon },
  Minimize2: { remix: RiCollapseDiagonalLine, lucide: Lucide.Minimize2, tabler: 'minimize', hugeicons: ArrowShrink01Icon },
  Minus: { remix: RiSubtractLine, lucide: Lucide.Minus, tabler: 'minus', hugeicons: MinusSignIcon },
  Monitor: { remix: RiComputerLine, lucide: Lucide.Monitor, tabler: 'device-desktop', hugeicons: MonitorIcon },
  Moon: { remix: RiMoonLine, lucide: Lucide.Moon, tabler: 'moon', hugeicons: Moon02Icon },
  MoreHorizontal: { remix: RiMoreLine, lucide: Lucide.Ellipsis, tabler: 'dots', hugeicons: MoreHorizontalIcon },
  MoreVertical: { remix: RiMore2Line, lucide: Lucide.EllipsisVertical, tabler: 'dots-vertical', hugeicons: MoreVerticalIcon },
  MousePointer2: { remix: RiCursorLine, lucide: Lucide.MousePointer2, tabler: 'pointer', hugeicons: MousePointer01Icon },
  MousePointerClick: { remix: RiCursorLine, lucide: Lucide.MousePointerClick, tabler: 'click', hugeicons: MousePointerClickIcon },
  MusicNote: { remix: RiMusic2Line, lucide: Lucide.Music, tabler: 'music', hugeicons: MusicNoteIcon },
  Navigation: { remix: RiNavigationLine, lucide: Lucide.Navigation, tabler: 'navigation', hugeicons: NavigationIcon },
  Network: { remix: RiListView, lucide: Lucide.Network, tabler: 'network', hugeicons: NetworkIcon },
  Option: { keycap: KEYCAP_ARTWORK.Option },
  Palette: { remix: RiPaletteLine, lucide: Lucide.Palette, tabler: 'palette', hugeicons: PaletteIcon },
  Printer: { remix: RiPrinterLine, lucide: Lucide.Printer, tabler: 'printer', hugeicons: PrinterIcon },
  PanelLeftClose: { remix: RiSidebarFoldLine, lucide: Lucide.PanelLeftClose, tabler: 'layout-sidebar-left-collapse', hugeicons: PanelLeftCloseIcon },
  PanelLeftOpen: { remix: RiSidebarUnfoldLine, lucide: Lucide.PanelLeftOpen, tabler: 'layout-sidebar-left-expand', hugeicons: PanelLeftOpenIcon },
  PanelRightClose: { remix: RiLayoutRight2Line, lucide: Lucide.PanelRightClose, tabler: 'layout-sidebar-right-collapse', hugeicons: PanelRightCloseIcon },
  PanelRightOpen: { remix: RiLayoutRight2Line, lucide: Lucide.PanelRightOpen, tabler: 'layout-sidebar-right-expand', hugeicons: PanelRightOpenIcon },
  Paperclip: { remix: RiAttachmentLine, lucide: Lucide.Paperclip, tabler: 'paperclip', hugeicons: PaperclipIcon },
  PenNib: { remix: RiPenNibLine, lucide: Lucide.PenTool, tabler: 'ballpen', hugeicons: PenTool02Icon },
  Pencil: { remix: RiEditLine, lucide: Lucide.Pencil, tabler: 'pencil', hugeicons: PencilEdit02Icon },
  PencilLine: { remix: RiEdit2Line, lucide: Lucide.PencilLine, tabler: 'pencil', hugeicons: PencilLineIcon },
  PencilSparkles: { remix: RiPencilAiLine, lucide: Lucide.PencilSparkles, tabler: 'pencil-star', hugeicons: AiEditingIcon },
  Pause: { remix: RiPauseLine, lucide: Lucide.Pause, tabler: 'player-pause', hugeicons: PauseIcon },
  Play: { remix: RiPlayLine, lucide: Lucide.Play, tabler: 'player-play', hugeicons: PlayIcon },
  PiMark: { brand: PiMarkArtwork },
  Pin: { remix: RiPushpinLine, lucide: Lucide.Pin, tabler: 'pinned', hugeicons: PinArtwork },
  PinLocation: { remix: RiPushpinLine, lucide: Lucide.Pin, tabler: 'pin', hugeicons: PinArtwork },
  PinOff: { remix: RiUnpinLine, lucide: Lucide.PinOff, tabler: 'pinned-off', hugeicons: PinOffArtwork },
  Plug: { remix: RiPlug3Line, lucide: Lucide.Plug, tabler: 'plug-connected', hugeicons: ConnectIcon },
  PlugZap: { remix: RiPlug3Line, lucide: Lucide.PlugZap, tabler: 'plug-connected', hugeicons: ConnectIcon },
  Plus: { remix: RiAddLine, lucide: Lucide.Plus, tabler: 'plus', hugeicons: PlusIcon },
  Power: { remix: RiShutDownLine, lucide: Lucide.Power, tabler: 'power', hugeicons: PowerIcon },
  Providers: { remix: RiFolderKeyholeLine, lucide: Lucide.KeyRound, tabler: 'key', hugeicons: KeyRoundIcon },
  Puzzle: { remix: RiStore2Line, lucide: Lucide.Puzzle, tabler: 'puzzle', hugeicons: PuzzleIcon },
  QuillWrite: { remix: RiQuillPenLine, lucide: Lucide.Feather, tabler: 'feather', hugeicons: QuillWrite01Icon },
  RefreshCw: { remix: RiRefreshLine, lucide: Lucide.RefreshCw, tabler: 'refresh', hugeicons: RefreshCwIcon },
  Replace: { remix: RiFindReplaceLine, lucide: Lucide.Replace, tabler: 'replace', hugeicons: ReplaceAllIcon },
  RestoreConversation: { remix: RestoreConversationSquareArtwork, lucide: Lucide.MessageCircleReply, tabler: 'message-circle-share', hugeicons: RestoreConversationRoundedArtwork },
  RestoreFiles: { remix: RestoreFilesSquareArtwork, lucide: Lucide.FileClock, tabler: 'file-time', hugeicons: RestoreFilesRoundedArtwork },
  RestoreFilesAndConversation: { remix: RestoreFilesAndConversationSquareArtwork, lucide: Lucide.MessageSquareDiff, tabler: 'file-diff', hugeicons: RestoreFilesAndConversationRoundedArtwork },
  Rewind: { remix: RiPlayReverseLargeLine, lucide: Lucide.History, tabler: 'history', hugeicons: LinkBackwardIcon },
  RotateCcw: { remix: RiRefreshLine, lucide: Lucide.RotateCcw, tabler: 'rotate-2', hugeicons: Refresh04Icon },
  Safari: { remix: RiCompass3Line, lucide: Lucide.Compass, tabler: 'compass', hugeicons: SafariIcon },
  ScanSearch: { remix: RiScan2Line, lucide: Lucide.ScanSearch, tabler: 'scan-eye', hugeicons: ScanSearchIcon },
  ScanText: { remix: RiScanLine, lucide: Lucide.ScanText, tabler: 'text-scan-2', hugeicons: ScanTextIcon },
  ScrollText: { remix: RiArticleLine, lucide: Lucide.ScrollText, tabler: 'file-text', hugeicons: ScrollTextIcon },
  Search: { remix: RiSearchLine, lucide: Lucide.Search, tabler: 'search', hugeicons: Search01Icon },
  SearchCode: { remix: RiFileSearchLine, lucide: Lucide.SearchCode, tabler: 'code', hugeicons: SearchCodeIcon },
  SearchX: { remix: RiSearchLine, lucide: Lucide.SearchX, tabler: 'search-off', hugeicons: SearchXIcon },
  Selection: { remix: RiDragMove2Line, lucide: Lucide.SquareDashed, tabler: 'square-dashed', hugeicons: SquareDashedIcon },
  Send: { remix: RiSendPlane2Line, lucide: Lucide.Send, tabler: 'send', hugeicons: SendIcon },
  Settings: { remix: RiSettings3Line, lucide: Lucide.Settings, tabler: 'settings', hugeicons: Settings01Icon },
  Smartphone: { remix: RiDeviceLine, lucide: Lucide.Smartphone, tabler: 'device-mobile', hugeicons: SmartphoneIcon },
  Settings2: { remix: RiEqualizer3Line, lucide: Lucide.SlidersHorizontal, tabler: 'adjustments-horizontal', hugeicons: Settings02Icon },
  Shapes: { remix: RiShapesLine, lucide: Lucide.Shapes, tabler: 'triangle-square-circle', hugeicons: GeometricShapes01Icon },
  ShieldCheck: { remix: RiShieldCheckLine, lucide: Lucide.ShieldCheck, tabler: 'shield-check', hugeicons: ShieldCheckIcon },
  FileShield: { remix: RiFileShield2Line, lucide: Lucide.ShieldAlert, tabler: 'shield-exclamation', hugeicons: FileSecurityIcon },
  SideChat: { remix: RiChat2Line, lucide: Lucide.MessageSquareText, tabler: 'message-flame', hugeicons: MessengerIcon },
  Shift: { keycap: KEYCAP_ARTWORK.Shift },
  NotebookPen: { remix: RiDraftLine, lucide: Lucide.NotebookPen, tabler: 'notebook', hugeicons: EnergyEllipseIcon },
  Notifications: { remix: RiVolumeVibrateLine, lucide: Lucide.BellRing, tabler: 'bell-ringing', hugeicons: BellIcon },
  Sparkles: { remix: RiSparklingLine, lucide: Lucide.Sparkles, tabler: 'sparkles', hugeicons: SparklesIcon },
  SourceCodeCircle: { remix: RiCodeBoxLine, lucide: Lucide.CodeXml, tabler: 'code-circle-2', hugeicons: SourceCodeCircleIcon },
  SourceCode: { remix: RiCodeBoxLine, lucide: Lucide.Code, tabler: 'code', hugeicons: SourceCodeIcon },
  Square: { remix: RiCheckboxBlankLine, lucide: Lucide.Square, tabler: 'square', hugeicons: SquareIcon },
  SquareArrowOutUpRight: { remix: RiArrowRightUpBoxLine, lucide: Lucide.SquareArrowOutUpRight, tabler: 'external-link', hugeicons: SquareArrowUpRightIcon },
  SquareDot: { remix: SquareDotArtwork, lucide: Lucide.SquareDot, tabler: 'square-dot', hugeicons: SquareDotIcon },
  SquareFunction: { remix: RiFunctions, lucide: Lucide.SquareFunction, tabler: 'function', hugeicons: FunctionSquareIcon },
  SquarePlus: { remix: RiAddBoxLine, lucide: Lucide.SquarePlus, tabler: 'square-plus', hugeicons: SquarePlusIcon },
  SquareTerminal: { remix: RiTerminalBoxLine, lucide: Lucide.SquareTerminal, tabler: 'terminal-2', hugeicons: ComputerTerminal02Icon },
  Stamp: { remix: RiVerifiedBadgeLine, lucide: Lucide.Stamp, tabler: 'rubber-stamp', hugeicons: StampIcon },
  StepForward: { remix: RiSkipForwardLine, lucide: Lucide.StepForward, tabler: 'player-skip-forward', hugeicons: StepForwardIcon },
  Stethoscope: { remix: RiStethoscopeLine, lucide: Lucide.Stethoscope, tabler: 'stethoscope', hugeicons: Hospital02Icon },
  StickyNotePlus: { remix: RiStickyNoteAddLine, lucide: Lucide.StickyNotePlus, tabler: 'note', hugeicons: NoteAddIcon },
  Subtitle: { remix: RiClosedCaptioningLine, lucide: Lucide.Captions, tabler: 'subtitles', hugeicons: SubtitleIcon },
  Sun: { remix: RiSunLine, lucide: Lucide.Sun, tabler: 'sun', hugeicons: Sun01Icon },
  Target: { remix: RiTargetLine, lucide: Lucide.Target, tabler: 'target', hugeicons: Target01Icon },
  Terminal: { remix: RiTerminalLine, lucide: Lucide.Terminal, tabler: 'terminal-2', hugeicons: TerminalIcon },
  TextAlignCenter: { remix: RiQuoteText, lucide: Lucide.TextAlignCenter, tabler: 'bubble-text', hugeicons: AiContentGenerator01Icon },
  TextFont: { remix: RiFontFamily, lucide: Lucide.CaseSensitive, tabler: 'letter-case', hugeicons: TextFontIcon },
  TextSearch: { remix: RiFileSearchLine, lucide: Lucide.TextSearch, tabler: 'text-recognition', hugeicons: TextSearchIcon },
  Type: { remix: RiFontSize, lucide: Lucide.Type, tabler: 'typography', hugeicons: TextIcon },
  WrapText: { remix: RiTextWrap, lucide: Lucide.WrapText, tabler: 'text-wrap', hugeicons: TextWrapIcon },
  ThumbsDown: { remix: RiThumbDownLine, lucide: Lucide.ThumbsDown, tabler: 'thumb-down', hugeicons: ThumbsDownIcon },
  ThumbsUp: { remix: RiThumbUpLine, lucide: Lucide.ThumbsUp, tabler: 'thumb-up', hugeicons: ThumbsUpIcon },
  Timer: { remix: RiTimer2Line, lucide: Lucide.Timer, tabler: 'clock-bolt', hugeicons: TimerIcon },
  Tools: { remix: RiWrenchLine, lucide: Lucide.Wrench, tabler: 'tool', hugeicons: Wrench01Icon },
  Trash2: { remix: RiDeleteBin6Line, lucide: Lucide.Trash2, tabler: 'trash', hugeicons: Delete02Icon },
  Undo2: { remix: RiArrowGoBackLine, lucide: Lucide.Undo2, tabler: 'arrow-back-up', hugeicons: Undo02Icon },
  Upload: { remix: RiUploadLine, lucide: Lucide.Upload, tabler: 'upload', hugeicons: UploadIcon },
  User: { remix: RiUser3Line, lucide: Lucide.User, tabler: 'user', hugeicons: UserIcon },
  UserRoundArrowLeft: { remix: RiUserReceivedLine, lucide: Lucide.UserRoundArrowLeft, tabler: 'user-share', hugeicons: UserArrowLeftRightIcon },
  Volume2: { remix: RiVolumeUpLine, lucide: Lucide.Volume2, tabler: 'volume', hugeicons: VolumeHighIcon },
  VolumeX: { remix: RiVolumeMuteLine, lucide: Lucide.VolumeX, tabler: 'volume-off', hugeicons: VolumeXIcon },
  WandSparkles: { remix: RiMagicLine, lucide: Lucide.WandSparkles, tabler: 'wand', hugeicons: WandSparklesIcon },
  Waypoints: { remix: RiRouteLine, lucide: Lucide.Waypoints, tabler: 'route', hugeicons: Navigator02Icon },
  Wrench: { remix: RiWrenchLine, lucide: Lucide.Wrench, tabler: 'tool', hugeicons: Wrench01Icon },
  X: { remix: RiCloseLargeLine, lucide: Lucide.X, tabler: 'x', hugeicons: Cancel01Icon },
  XCircle: { remix: RiCloseCircleLine, lucide: Lucide.CircleX, tabler: 'circle-x', hugeicons: CancelCircleIcon },
  XSquare: { remix: RiCloseLargeLine, lucide: Lucide.SquareX, tabler: 'square-x', hugeicons: CancelSquareIcon },
  Zap: { remix: RiFlashlightLine, lucide: Lucide.Zap, tabler: 'bolt', hugeicons: FlashIcon },
  ZoomIn: { remix: RiZoomInLine, lucide: Lucide.ZoomIn, tabler: 'zoom-in', hugeicons: ZoomInIcon },
  ZoomOut: { remix: RiZoomOutLine, lucide: Lucide.ZoomOut, tabler: 'zoom-out', hugeicons: ZoomOutIcon },
} satisfies Record<string, Glyph>

type GlyphName = keyof typeof GLYPHS
type OutlineName = { [K in GlyphName]: (typeof GLYPHS)[K] extends StyledGlyph ? K : never }[GlyphName]
// Static and motion marks share the same geometry and line endings.
export type PithGlyphSet = Record<OutlineName, PithGlyph>
export const outlineStyle = {
  strokeLinecap: iconFamily === 'dsh' || (iconFamily === 'pith' && pithCut === 'facet') ? 'butt' : 'round',
  strokeLinejoin: iconFamily === 'dsh' ? 'miter' : 'round'
} as const
const pithGlyphs: PithGlyphSet = iconFamily === 'dsh' ? /* @__PURE__ */ createDshGlyphs()
  : pithCut === 'facet' ? /* @__PURE__ */ createFacetGlyphs()
    : pithCut === 'minimal' ? /* @__PURE__ */ createMinimalGlyphs()
      : /* @__PURE__ */ createContourGlyphs()
const pithByName: Partial<Record<GlyphName, PithGlyph>> = pithGlyphs

function drawOutline(paths: OutlineArtwork, weightScale: number) {
  return paths.map(([tag, attributes], key) => {
    const { strokeWidth } = attributes
    if (typeof strokeWidth === 'number' && weightScale !== 1) {
      return createElement(tag, { ...attributes, strokeWidth: strokeWidth * weightScale, key })
    }
    return createElement(tag, { ...attributes, key })
  })
}

function createIcon(name: GlyphName, glyph: Glyph): IconComponent {
  const Component = forwardRef<SVGSVGElement, IconProps>(({ size = UI_ICON_SIZE.normal, ...props }, ref) => {
    const shared = {
      ref,
      'aria-hidden': props['aria-label'] || props['aria-labelledby'] ? undefined : true,
      focusable: 'false' as const,
      'data-app-icon': name
    }
    const { strokeWidth, absoluteStrokeWidth, stroke, fill, viewBox: _viewBox, children: _children, ...svgProps } = props
    const RemixGlyph = 'remix' in glyph ? glyph.remix : null
    if (iconFamily === 'remix' && RemixGlyph) {
      return (
        <RemixGlyph
          {...shared}
          size={size}
          data-icon-family="remix"
          {...svgProps}
          stroke="none"
        />
      )
    }
    if ((iconFamily === 'pith' || iconFamily === 'dsh' || iconFamily === 'tabler' || iconFamily === 'lucide') && 'lucide' in glyph) {
      const pith = iconFamily === 'pith' || iconFamily === 'dsh' ? pithByName[name] : undefined
      const nativeWeight = pith?.strokeWidth ?? OUTLINE_STROKE_WIDTH
      const numericSize = Number(size)
      const weight = (strokeWidth ?? nativeWeight) * (absoluteStrokeWidth && numericSize > 0 ? 24 / numericSize : 1)
      const artwork = pith?.paths ?? (iconFamily === 'tabler' ? TABLER_OUTLINE[glyph.tabler] : glyph.lucide)
      // DSH's non-scaling strokes already use CSS pixels. Avoid a second
      // size correction when the caller requests an absolute stroke.
      const scale = iconFamily === 'dsh' && absoluteStrokeWidth && strokeWidth !== undefined
        ? strokeWidth * (24 / UI_ICON_SIZE.compact) / nativeWeight : weight / nativeWeight
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill={fill ?? 'none'}
          stroke={stroke ?? props.color ?? 'currentColor'}
          strokeWidth={weight}
          {...outlineStyle}
          {...shared}
          data-icon-family={iconFamily}
          data-optical-size={pith?.compact ? 'auto' : undefined}
          {...svgProps}
        >
          {pith?.compact ? <>
            <g data-cut="standard">{drawOutline(artwork, scale)}</g>
            <g data-cut="compact" display="none">{drawOutline(pith.compact, scale)}</g>
          </> : drawOutline(artwork, scale)}
        </svg>
      )
    }

    const artwork = 'brand' in glyph ? glyph.brand : 'keycap' in glyph ? glyph.keycap : glyph.hugeicons
    // Branding and the legacy Phosphor pins retain their own filled canvases.
    if (typeof artwork === 'function') {
      const AppGlyph = artwork
      return (
        <AppGlyph
          {...shared}
          size={size}
          data-icon-family="app-artwork"
          {...svgProps}
        />
      )
    }
    return (
      <HugeiconsIcon
        {...shared}
        size={size}
        // Wrench's tiny handle dot is encoded at 2px; keep the stroke-only
        // drawing at the family's 1.5px weight without outlining filled details.
        strokeWidth={artwork === Wrench01Icon ? UI_ICON_STROKE : undefined}
        data-icon-family={'keycap' in glyph ? 'lucide-keycap' : 'hugeicons'}
        {...props}
        icon={artwork}
      />
    )
  })
  Component.displayName = name
  return Component
}

const ANIMATED_GLYPHS = {
  check: 'Check',
  minus: 'Minus',
  cancel: 'X',
  complete: 'CircleCheck',
  spinner: 'LoaderCircle'
} as const

export type AnimatedGlyph = keyof typeof ANIMATED_GLYPHS

export function animatedGlyph(name: AnimatedGlyph) {
  const key = ANIMATED_GLYPHS[name]
  const glyph = GLYPHS[key]
  if (iconFamily === 'pith' || iconFamily === 'dsh') {
    const { paths, strokeWidth } = pithGlyphs[key]
    return { family: iconFamily, paths: paths as OutlineArtwork, strokeWidth } as const
  }
  if (iconFamily === 'remix') return { family: iconFamily, Glyph: glyph.remix } as const
  if (iconFamily === 'hugeicons') return { family: iconFamily, paths: glyph.hugeicons, strokeWidth: UI_ICON_STROKE } as const
  const paths: OutlineArtwork = iconFamily === 'tabler' ? TABLER_OUTLINE[glyph.tabler] : glyph.lucide
  return { family: iconFamily, paths, strokeWidth: OUTLINE_STROKE_WIDTH } as const
}

// Keep semantic names at call sites; map their artwork only here.
export const AlertCircle = /* @__PURE__ */ createIcon('AlertCircle', GLYPHS.AlertCircle)
export const AlertTriangle = /* @__PURE__ */ createIcon('AlertTriangle', GLYPHS.AlertTriangle)
export const FullAccess = /* @__PURE__ */ createIcon('FullAccess', GLYPHS.FullAccess)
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
export const Stop = /* @__PURE__ */ createIcon('Stop', GLYPHS.Stop)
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
export const CopyMarkdown = /* @__PURE__ */ createIcon('CopyMarkdown', GLYPHS.CopyMarkdown)
export const Dashboard = /* @__PURE__ */ createIcon('Dashboard', GLYPHS.Dashboard)
export const Database = /* @__PURE__ */ createIcon('Database', GLYPHS.Database)
export const Discuss = /* @__PURE__ */ createIcon('Discuss', GLYPHS.Discuss)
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
export const FolderX = /* @__PURE__ */ createIcon('FolderX', GLYPHS.FolderX)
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
export const HourglassCog = /* @__PURE__ */ createIcon('HourglassCog', GLYPHS.HourglassCog)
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
export const FlatList = /* @__PURE__ */ createIcon('FlatList', GLYPHS.FlatList)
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
// DSH supplies a heavier up arrow specifically for the primary send action.
export const ComposerSend = iconFamily === 'dsh' ? Send : ArrowUp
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
