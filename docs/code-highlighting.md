# Code highlighting

Settings → Appearance → Code highlighting selects separate light and dark
palettes from the built-in Pith pair and the installed Shiki theme catalog.
Button dropdowns filter by mode, with bounded scrolling lists. Light and dark
previews appear side by side with their color modes fixed independently of the
interface. Restoring defaults selects Pith in both slots. Explicit choices,
including the former GitHub high-contrast pair, are retained. The built-in
pair follows the desktop syntax categories, with light inks deepened to keep
small tokens readable on the code canvas and both diff backgrounds.

`lib/code-themes.ts` owns the catalog, defaults, validation and cache identity.
`lib/code-theme-settings.ts` persists this renderer appearance preference in
localStorage alongside fonts, publishes live changes, and
receives storage updates in auxiliary windows. Unknown themes and themes in the
wrong light/dark slot fall back independently to the defaults at startup.

Chat and Markdown code blocks, notebook source, tool code output and highlighted
diffs use `AgentCode`. File source and read-tool previews tokenize in a disposable
worker with the same theme snapshot. With both Pith defaults, a single grammar
pass emits CSS variable references that resolve in either color mode. Other
pairs use Shiki's two-theme tokenization.

File source fetches mounted rows first, then prefetches nearby pages in both
directions, favoring the direction of travel. Each worker response can start
the next request immediately. Only changes to mounted pages notify the view.
A bounded page cache retains syntax when reversing direction. The source pane
keeps extra rows painted above and below the viewport, shifts that window in
steps, and fills it before paint if a jump goes beyond the buffer. Token spans
use reusable style templates and literal text nodes to preserve source fidelity
and native search ranges. The worker
keeps grammar checkpoints for scrolling and line links, so multiline syntax
can carry into a distant window. It yields to newer windows and stops when
the preview becomes inactive. Both token caches include the entire theme pair,
so an in-flight result belongs only to its original selection. Themes load on
demand and remain available offline in the packaged app.

Streaming blocks and large or intentionally plain previews retain their existing
highlighting limits. Code surfaces keep their
app-owned backgrounds, frames and diff addition/deletion colors; inline code
and terminal ANSI colors keep their separate rendering rules. Inline code takes
the interface's inner corner radius.

The `code-themes` UI suite checks button selection, both preview modes, actual rendered colors
across main-thread and worker surfaces, rapid switches, window synchronization,
reload persistence, invalid stored choices and all supported locales. Adjacent
checks are listed in the [test catalog](../scripts/tests/manifest.mjs).
