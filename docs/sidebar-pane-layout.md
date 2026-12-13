# Responsive sidebar panes

`src/renderer/src/sidebar-pane-layout.css` is the shared standard. `SidebarPanel` establishes named inline-size container `sidebar-pane`; standalone panes use `sidebar-pane-container`. Query available pane width, not viewport/fullscreen state; direct resize writes must work without remounting React trees.

| Width | Layout |
| --- | --- |
| Below 20rem | One statistics column |
| 20rem | Two statistics columns |
| 36rem | Three columns; selector/search may share a row |
| 48rem | Four columns; navigation/inspector side by side |
| 72rem | Six columns |

`pane-readable` caps file and notebook prose at 48rem, `pane-data` caps structured data at 72rem, and `pane-picker` caps the new-tab page at 44rem. Conversations and their composers share the `chat-column` width. Source/diff/terminal/browser/table/media canvases retain available width.

The new-tab page shows two pane cards per row, using the same icons as the open tabs. Shortcut hints follow the current bindings and collapse at narrow widths. Recently opened pages and files sit below the cards and can share a row in a wider pane. Web entries show the full URL beneath the title. Each list has its own clear action.

Context uses the full pane width. The system prompt and available memory excerpts expand as plain text with independent scrollports. Both use the same two interface sizes as the statistics. Their counts and copy actions wrap below the disclosure label when needed.

Current context shares column tracks between the four live measurements and the provider, model, thinking level and automatic compaction threshold below. Both rows fold into pairs when the live measurements no longer fit. Long identifiers wrap within their column. Wide panes show three request fields per row and independent columns for instructions/tools and conversation content. Billing and activity also share the wide pane. Usage changes and turn boundaries update statistics automatically. Request revisions refresh memory and any open prompt. Polling and resizing preserve expansions. Changing sessions clears the previous readout immediately.

`pane-workspace` bounds independent navigation/detail scrollports. Narrow panes start at 40%/60% with an adjustable horizontal handle; wide panes use a vertical handle. Keep narrow minima 8rem/10rem and wide minima 14rem/20rem. Each orientation retains its saved size and clamps to current bounds. No detail yields one master row. `pane-columns` provides similar proportions for sections sharing a scrollport.

Every navigation/detail boundary in a wide pane is draggable through `PanelResizeHandle`. The shared `useWidePaneSplit` hook serves Git and Debug, with 16rem/20rem floors, keyboard steps, a grid-owned CSS variable during drag and a saved preference on release. It reads handle visibility from named-container CSS, so inner padding cannot disagree with the breakpoint. Git retains a width per workspace/view; Debug retains its preferred width in local storage. Narrow layouts hide these vertical handles; fitting a smaller wide pane preserves the preference for later expansion. File trees and Trajectory retain their existing resize owners.

Trajectory uses a record list and detail inspector directly below its filters. The workspace fills the remaining pane height, with persistent selected fills on record rows and document buttons.

Record excerpts and exact tool-call jumps use bounded worker metadata, not full document reads. Older historical assistant records share model-request identity/filter semantics. Preserve the old inspector until a new record/node loads; replace breadcrumb/content together. Resizing preserves drafts, selections, expansions and DOM identity; never render duplicated narrow/wide pane trees or refetch on width alone.

All controls use beUI/theme tokens/i18n. Use independent `FadeScroll` edges, invisible scrollbar chrome and focus-ring padding. Content surfaces have no hover elevation.

Audio and video previews share beUI playback controls (Button, Range Slider and Select) over native media elements using the seekable `pith-media` stream. Their own named pane container wraps the controls as space narrows, preserving the media element, position, volume and rate during resizing and refresh. Video full screen includes the control surface; speed options stay inside that surface while full screen is active. Playback rejection is recoverable, while decode failures show the existing file notice. `media-preview` exercises these interactions with actual audio/video fixtures.

## Workspace width and divider behaviour

The permanent navigation strip sits outside the width shared by sessions, conversation and the right rail. The native minimum content width is the navigation strip plus the conversation floor. `src/shared/workspace-layout.ts` defines these limits and the distance the pointer must travel through a stop. `lib/panel-layout.ts` fits the visible split, and `use-workspace-panels.ts` applies it to the panels.

The conversation gives up spare width first. Once it reaches its floor, the result depends on the gesture.

| Gesture | At the conversation floor |
| --- | --- |
| Grow sessions to the right | Compress the docked rail. At its minimum, further travel through the stop folds it. Sessions stop at their own maximum or the space left by the conversation. |
| Grow the rail to the left | Hold the sessions width fixed. The rail has no fixed upper limit. Pulling through the stop expands the rail over the conversation. Exiting restores the previous docked split when it still fits. |
| Shrink either panel directly | Hold at its minimum, then fold on continued travel. Reopening uses its previous preferred width. |
| Shrink the native window | Compress the panel opposite the moving edge, or the only visible panel. Fold it before compressing the remaining panel. A large bounds change can cross both stops. |

Main reads the native origin and width together, including corner resizes. Manual macOS and Windows window-edge drags use Electron’s cancellable `will-resize` event for resistance. Other window managers and programmatic bounds changes fit the accepted size immediately. Window growth restores panels folded for space with a small margin to prevent repeated toggling near a boundary. Explicitly folded panels stay closed.

When sessions cannot dock, their trigger opens the existing sheet. A requested right tab that cannot dock even on its own opens over the conversation. Exiting that overlay returns to chat. The conversation’s pane session owns the right rail mode throughout.

Direct resizing writes each panel’s own width variable. Only a deliberate divider adjustment saves a preferred width, leaving the other preference intact. The `panel-layout` suite covers the fitting rules. The built `window-chrome` fixture measures live divider movement, native bounds changes from both sides, the narrowest window and fullscreen transitions.

## Conversation ownership

Each conversation owns its right-rail tabs, active destination, picker and closed, docked or fullscreen mode. A session file identifies one conversation and its execution directory, so two chats in one project and two projectless chats have independent rails. A new conversation starts with the rail closed. The window keeps its preferred docked width across conversations.

Recent layouts, open file paths and views, file-tree preferences and the selected review turn are saved in renderer preferences. During a run of the app, each chat also retains its Git navigation, review file disclosures and side-chat draft and answers. File readers use the timed retention described in [file previews](file-preview.md), with independent state even when two chats open the same path. Switching conversations detaches terminal screens. A live shell keeps its process, current directory and scrollback and reattaches when its chat is selected again. Explicitly closing the Terminal tab closes that chat's shells. A restored Terminal tab can start a new shell after an app restart.

The recent-file list keeps the five latest explicitly opened files per project folder. Sessions in that folder share the list, and it survives app restart. Opens from the file tree, conversation links and previews update the order. Reopening a recent file uses the current conversation's file viewer. Clearing the list removes that project's history while keeping its open tabs. Projectless chats show the browser's recent pages.

Side chat uses the shared composer. Each question can include images and bounded file previews. It inherits the owning session's model until the user picks one for the side chat. The override, draft and exchanges live in memory until the tab closes. Answers use a separate no-tools request.

Browser hosts can keep running while their conversations are in the background. Browser links, tab popups, downloads, SSH sessions and debug-launched terminals are routed to their owning conversations. Background activity can add a tab to its owner without changing the visible conversation's pane. Closing a browser or terminal panel releases the corresponding resources for its chat. See [embedded browser](architecture/embedded-browser.md) for guest lifetime and restore behavior.

## Verification

```sh
node scripts/check-present-trajectory-ui.mjs
node scripts/check-context-detail-ui.mjs
node scripts/check-debug-ui.mjs
```

UI checks require a build and measure narrow/docked/breakpoint/fullscreen states across supported locales and themes. `PI_PANE_SCREENSHOT_DIR` retains context and trajectory galleries. Shared rail changes also require file-browser, written-file-preview, window-chrome, corners and terminal checks.
