# File previews

`src/shared/preview.ts` is the routing contract for file panes and links. `readsAsText` is the only document-read gate. Binary formats use dedicated typed readers through `window.pi`; Save As copies the complete original file.

Each file tab carries its own tree-column choice. A conversation link opens rendered formats on their preview. HTML and TeX open on Source. The toolbar’s view button shows the current mode and opens a menu of available modes with a checkmark beside the selection. The new tab keeps the file tree folded until its tree toggle ("Show file tree") is used. Browsing from the Files tab's tree reveals the file by expanding its ancestors and showing the tree column. A link opened from inside a preview keeps the reading tab's arrangement.

`FilePreviewRetention` keeps the active rail preview and up to three recently used inactive previews across conversations. Each inactive preview is released 90 seconds after leaving it. When the limit is reached, the least recently used preview is released first. Hidden layers keep their last viewport size and become inert. Audio and video pause on leaving and can resume from the same time. Closing a file or removing its conversation releases its preview immediately. Tabs remain available after expiry and reopen from their saved view settings and any lightweight reading position already tracked by the file store. This retains the current file view, not parallel instances of Source, Preview and Diff; switching between those modes can unmount a viewer.

The rightmost **More actions** menu includes Show in Folder, Save As, Add file to draft and Copy source when applicable. With the file tree open, it also offers the Git change toggle for a repository. Narrow panes move additional actions into that menu to keep the toolbar on one line.

An HTML preview keeps the same live guest when switching rail tabs or conversations, or folding the rail, within this budget. Window focus and completed turns still revalidate the file tools and source, but do not navigate the HTML guest. Use **Refresh files** to reload the HTML and its assets.

On macOS the default-open toolbar button uses the associated application's original logo at a slightly larger toolbar size. Launch Services identifies the application for the complete file URL; a bounded main-process AppKit reader loads its declared bundle icon directly, avoiding the extra system tile that display-icon APIs can compose around the original artwork. It supports ICNS/PNG and asset-catalog resources without app-specific mappings. Icon reads deduplicate in a bounded short-lived cache; file associations revalidate on visits, refresh and window focus. Missing associations or unreadable original artwork and other platforms retain the shared open-file glyph; their Electron protocol lookup does not resolve file-type applications.

## PDF

Install, development and build preparation stage PDF.js support files and their licenses from the installed `pdfjs-dist` package: Adobe CMaps, standard fonts, ICC profiles, and WebAssembly decoders with JavaScript fallbacks. The viewer and attachment covers use the same local resource URLs, without a CDN. CMaps support selection and search in embedded CJK fonts without a `ToUnicode` map. The image decoders render scans that store page content as CCITT, JBIG2 or JPEG 2000 images. The `pdf-preview` suite checks the rendered pixels of a CCITT scan with both the development server and built local assets.

Hover or click the first PDF toolbar button to preview page thumbnails over the document. Moving away from the button and the thumbnails closes the temporary preview. The pin control keeps the floating panel in place and reserves the area to its right for the document. Fit presets center pages in that area, and manual zoom keeps its scale. Click either the toolbar button or the unpin control to hide a pinned panel. Selecting a thumbnail jumps to its page. The selection follows navigation in the document.

Thumbnails share the viewer's range-backed PDF.js document. After the first page paints, the preview warms nearby thumbnails. The sidebar renders a window of high-density thumbnails and reuses its bounded cache when reopened. Retained file tabs keep the pinned layout and pause thumbnail work while hidden.

PDF initialization, zoom and internal destinations must scroll only the PDF viewport. When a short document fits completely, pdf.js otherwise walks through non-overflowing ancestors and can scroll the clipped workspace, moving the rail tab strip and toolbars offscreen. The app override in `components/app/pdf-viewer.css` retains a minimal local scroll range so that traversal stops at the PDF viewport. `pdf-preview` exercises this with the real rail, an overflowing workspace sibling, docked/fullscreen layouts and Markdown tab switches.

## TeX

A `.tex` tab opens on Source, including after restoring a saved layout. Selecting Preview compiles that exact file from its own directory and opens the result in the same tab. Main uses an existing `% !TeX program` declaration from the supported list, then checks for LuaTeX-specific and XeTeX-specific commands or packages. Unicode and CJK documents prefer XeLaTeX. Ordinary documents prefer pdfLaTeX. Discovery uses the executable path and common installation locations, including `/Library/TeX/texbin` on macOS.

TeX Live can use `latexmk` to resolve references and bibliography across compilation passes. Direct engine invocations support an additional pass when the engine requests one. Main supplies noninteractive, fail-fast arguments with shell escape disabled. `latexmk` runs with `-norc`, and direct MiKTeX invocations disable package installation. The compiler needs a backend that can enforce writes to private scratch directories on macOS or Linux. Compiler caches are private to the app process, and project files serve as read-only inputs.

The app retains one successful PDF per source for its lifetime and gives each viewer a window-scoped range lease. An open Preview revalidates the current source on activation and observes atomic saves while visible. The source content fingerprint controls reuse. To pick up a changed included file, image or bibliography, choose Recompile. That action discards the cached PDF, checks for installed tools again and starts a fresh build. A cancelled or superseded build cannot publish a result. Missing engines or dependencies, compilation errors and timeouts appear in the center of Preview, with Source and Recompile available. `tex-preview` exercises these states through the production bridge and PDF viewer with a controlled compiler.

## Word and PowerPoint

Office file previews are off by default. Enable them under Settings → General → Files and storage to open DOC, DOCX, RTF, ODT, PPT and PPTX. A visible composer attachment starts a full LibreOffice export. DOCX, PPTX and ODT cards can display a saved PNG or JPEG thumbnail while the export runs. If the thumbnail is missing, blank or unreadable, the card uses page one of the exported PDF. Clicking the card joins the same export. The sidebar shows a loading indicator until the complete searchable PDF is ready. When LibreOffice is missing, the pane offers the [official LibreOffice download](https://www.libreoffice.org/download/). Refresh files checks again after installation.

When Office previews are enabled, app startup starts a private headless LibreOffice engine in the background. Enabling the preference in a running app also starts it immediately. The engine exports a bundled one-page DOCX and one-slide PPTX to PDF, removes those temporary files and stays ready between requests. A request arriving during warmup or another export can use an independent process and profile. A stopped engine is replaced after cancellation or an idle crash. Disabling Office previews or quitting releases the engine and its private files.

Main searches the executable path and standard installation directories. Installing LibreOffice while the app is open takes effect on the next preview request. Installations that cannot keep a background engine use the same PDF export in a fresh process. Each job reads a bounded scratch copy, with macros and active content disabled. macOS jobs share a background-only launcher. Parallelism follows available CPU and memory, and switching tabs lets an export finish.

Main caches the latest successful PDF for each opened source throughout the app session and bounds the extra exports created by attachments. Opening an Office preview or choosing Refresh files checks the source revision and reuses the export when it matches. A retained preview keeps its current PDF across tab switches, window focus changes and completed agent turns. Concurrent requests for the same file revision share the PDF export and thumbnail read. Thumbnail reads have separate capacity, bounded ZIP and image reads, and a small revision-keyed memory cache. Renderers read PDFs by range through window-scoped handles, which expire on tab close or renderer reload. A replaced PDF stays readable until its last viewer releases it, and quitting removes the cached exports.

The PDF viewer provides text selection, search, page navigation, zoom, and fit controls. LibreOffice determines fonts and page layout during export. Open in Default App, Show in Folder and Save As continue to use the original Office file.

## Find in files

The Find button and Cmd/Ctrl+F search source, rendered Markdown or PDF text. Other text previews still open Source for search. Source and rendered Markdown share match-case, whole-word and regular-expression options. Markdown indexes rendered text (including adjacent inline formatting), not link destinations or the underlying markup. Matches use the same gold/orange palette as browser find. Enter and Shift+Enter wrap in opposite directions and reveal the active result in the file's scrollport.

PDF find uses the document's native text layer, with match-case and whole-word options. It searches across pages and can bring a matching page into view before it has rendered. Image-only scans without embedded text have no matches; the preview does not run OCR. Closing find or leaving a retained preview releases its highlights.

With regular-expression mode off, `*` matches zero or more characters and `?` matches one character. Use `\*` and `\?` to find the symbols themselves. Source and rendered Markdown wildcards stay within a line. PDF wildcards search each page's normalized text layer.

In filesystem and archive trees, `*.ipynb` matches basenames at every depth. A slash anchors the pattern to the relative path, and a complete `**` segment spans zero or more folders. For example, `notes/**/lesson?.ipynb` includes notebooks directly in `notes` as well as its subfolders.

## Archives and data

ZIP, TAR, TAR.GZ/TGZ and GZ have a searchable, windowed file tree. `FileTreeView` composes the same beUI collection, row geometry, labels and keyboard controls for archives and the filesystem sidebar. Navigation rows own their gray hover fill through the ordinary CSS color transition, so virtual row transforms cannot move a shared animation over a row the pointer already left. Folders only expand/collapse and never acquire persistent selection; only files open previews. Search keeps matching ancestor branches. Returning from a file preview leaves the tree unselected while restoring the keyboard anchor, expansion, query and scroll position through `FileBrowserStore`; these reading choices survive tab revisits. The archive toolbar has a fixed height through expansion and file previews. Extremely deep paths or excessive implicit directories retain their remaining path as one label within the tree's construction budget.

ZIP filenames decode from raw bytes before separator normalization. UTF-8 flags and CRC-checked Unicode Path extra fields take precedence; bounded GBK/Big5 evidence across the archive helps decode short basenames, including legacy bytes that also form valid UTF-8. Otherwise unmarked valid UTF-8 is accepted. Unlabelled short names remain ambiguous without other evidence: GBK is preferred when Chinese byte patterns explain CP437 box-drawing/Greek glyphs, otherwise CP437 is retained. The filesystem tree already uses Unicode names from native directory reads. Filename decoding never changes entry ordinals or original bytes.

Opening a file reads its bounded content directly, without extracting it. Text uses the existing source viewer, structured text uses the tree viewer, and supported images use the shared image preview. Nested binary files, encrypted entries, links and unsafe paths are not opened. Complete ZIP entry reads validate CRC. TAR traversal stops at its scan budget and reports a partial tree. GZ represents its single decoded stream; its stored size is the gzip trailer's modulo-32-bit size.

Parquet uses footer metadata and range reads with `hyparquet`, including bounded decompression. The grid requests row pages and preserves 64-bit integer strings. SQLite queries a bounded private database/WAL snapshot with a read-only connection, query-only transactions and disabled extension loading. This prevents SQLite's shared-memory sidecar handling from writing beside the original file. Snapshots have a byte ceiling in `src/main/file-preview/data.ts`; cancellation and disposal reclaim their service-owned directory. The viewer lists ordinary main tables and their visible columns, excluding views, virtual/shadow tables and generated columns. Table selection and the Data/Schema view live in `FileBrowserStore`. SQLite row totals remain unknown instead of running a full-table count. WAL fingerprints invalidate stale rows when commits change the data.

`src/shared/file-preview.ts` owns DTOs and entry, column, row, page and cell budgets. The main readers add range, metadata, decompression and traversal budgets. Worker jobs have bounded admission, memory and time; closing a pane releases its request, closing a window cancels its owned work, and quit disposes the service. A changed file produces a refresh notice rather than combining incompatible snapshots. Unsupported compression or an oversized row group yields an explicit notice.

A non-cleared rollback journal reports busy: the preview does not recover the source or display potentially uncommitted main-file pages. Live databases using in-memory/off journaling have no durable rollback evidence; this viewer targets stable files and committed WAL snapshots, not a debugger for those modes.

`src/main/file-preview/` owns filesystem work in a disposable Node worker emitted as `out/main/file-preview-worker.mjs`. Main performs path and query validation before dispatch. The renderer's bounded caches deduplicate active requests, reject released responses and keep table snapshots across pane mounts. Width changes neither replace the canvas nor trigger reads.

## Structured text and encodings

JSONC accepts comments and trailing commas. JSONL/NDJSON shows records as an array; capped reads keep complete lines and identify invalid record line numbers. YAML supports multiple documents and limits alias expansion. TOML and XML produce the same finite tree. XML DTD/entity declarations are rejected. Parsing runs in a disposable browser worker with depth/node limits and a deadline. Syntax or size failures leave Source available.

Text previews detect UTF-8, UTF-16 LE/BE, GBK/GB18030 and Big5 automatically. Detection prefers BOM/UTF-16 evidence and strict UTF-8; Chinese encoding guesses follow only when UTF-8 fails. Short or ambiguous input may remain uncertain. Source and archive text previews expose no encoding control. Delimited previews also detect the encoding for record-aligned slices. Decoding never changes the original bytes.

## Git differences

The Files tree shows changes within the active Git workspace. It marks changed files and their parent folders, and can show line counts from both the index and working-tree comparisons. Deleted paths stay in the tree and open their diff. The toolbar toggle is saved with the rail layout. Opening the tree, refreshing files, window focus and completed agent turns refresh the indicators. Changed files use the active icon pack's status glyphs.

`FileBrowserCache` retains bounded diff snapshots across pane mounts and deduplicates active reads. Entering Diff validates HEAD and the working tree in the background while keeping the last snapshot visible; refresh, window focus and completed agent turns do the same. Unchanged reads retain snapshot identity. Refresh revokes older requests, and closing a tab or clearing the store drops its cached diffs so late responses cannot restore them.

The file diff scrollport publishes its attached root as the review body's layout key. This recalculates virtual rows before paint after restoring a saved scroll position, so a distant diff does not briefly show an empty viewport.

Settings → Appearance → Interface sets the default diff layout (stacked unless changed). Changing it updates open diffs across windows. Each layout button switches its own view between stacked and side-by-side without changing the default. In Review the toolbar button applies to the entire file list, including collapsed files. Tool rows show the layout and wrapping controls when expanded. The side-by-side layout aligns each change run, repeats its context on both sides and leaves a blank opposite unmatched lines. Both sides share vertical positioning and each has its own horizontal scroll range when wrapping is off. Line wrapping starts enabled in both layouts. The Files pane saves its diff wrap choice separately from source wrapping. Long patches keep a bounded window of visible rows and wrapped continuations. Review, checkpoints and restore history, Git, file previews and transcript tool results share these rows and follow the detailed or simplified display preference. Markdown `diff` fences also offer the comparison while keeping the original patch available to copy.

## Verification

After `npm run typecheck && npm run build`, run:

```bash
npm test -- --no-prepare --suite file-preview-data,file-preview-ui,file-browser-cache,file-browser,preview-routing,table-preview,pdf-preview,office-preview,office-converter,media-preview,html-preview --strict-skips
```

The data suite creates real archives, Parquet row groups and SQLite/WAL databases; it checks legacy ZIP names, Unicode metadata/CRC, limits, corruption, parser failures, cancellation, encoding recovery and original-byte fidelity. The UI suite uses the production preload and main worker with real Chromium interactions. It samples painted hover-exit frames for archive/sidebar rows and ordinary/context menu actions, including transfers between rows, and checks stable geometry and cleared fills. It also covers archive tree/keyboard/search behavior, fixed toolbar geometry, 4,800-entry windowing, grid paging, localization and resize/revisit behavior. `PI_FILE_PREVIEW_SCREENSHOT_DIR` retains its screenshot gallery outside the repository.

7z/RAR and archive-contained PDF, video, audio or nested databases are outside this first batch.
