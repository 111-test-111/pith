# File-type icons

`FileTypeIcon.tsx` shares artwork across file trees, rail tabs, Git lists,
attachments, sent-message file chips, delivered files, Markdown file links,
tool titles and summaries. Trees and tabs use 16px from `icon-metrics.ts`,
cards use 18px, and inline link icons follow the surrounding text. Tool titles
cap their icon at the compact size and align it within the trimmed label.
Folders and toolbar actions use the shared UI adapter, which defaults to Pith Facet.

## DeepSeek Harness

`VITE_PITH_UI_ICON_FAMILY=dsh npm run dev` pairs the DSH interface with its
file icons. Use `VITE_PITH_FILE_ICON_FAMILY=dsh` to select the same file set
independently, or `minimal-dsh` to restore the previous pairing.

The snapshot in `resources/dsh-file-icons/artwork.json` contains 48 square
code and configuration icons on a 20-unit grid and 11 traditional glyphs on a
28-unit grid. Both keep their original colors in light and dark themes.
The folder drawing ships in the snapshot and build. Tree folders still use
the interface's open and closed glyphs.

`lib/dsh-file-icons.map.json` records the upstream revision and case-insensitive
associations. Exact names such as `package.json` take priority over prefixes
like `.env.` and `Dockerfile.`, followed by compound suffixes such as
`.component.ts` and plain extensions. Unknown files use `other`.
Dart files use Flutter artwork only when a caller supplies a project snapshot
whose `pubspec.yaml` contains `flutter:`. The lookup performs no file reads.

To refresh with Node 24, run
`node scripts/generate-dsh-file-icons.mjs /path/to/deepseek-harness` and
`npm run prepare:file-icons`. The importer renders the upstream JSX with
its static theme colors, checks the code artwork against the design manifest,
and refreshes the shared DeepSeek Harness MIT license. Normal builds are offline.

## Pith Soft Geometry and Minimal

Development and production builds pair Facet with the light
Minimal file icons (`minimal-dsh`). Their 1.5-unit outlines match the 1px
stroke of Facet at 16px. Minimal UI uses the standard 2-unit
weight (`minimal`). Contour, Contour Ink and all remaining UI packs
default to Soft Geometry (`pith`).

An explicit `VITE_PITH_FILE_ICON_FAMILY` overrides these pairings. Set it to
`minimal-contour` for Minimal artwork with Contour’s 1.75-unit base stroke.
In the lighter Minimal variants, filled dots shrink less than the outlines
and white document letters retain a slightly heavier stroke for contrast.

Edit Soft Geometry's 16-unit SVGs in `resources/pith-file-icons/`.
Use a base stroke of 1.167 units on this grid to match Contour's 1.75 units
on a 24-unit grid. Compensate for local transforms on lettering so the
rendered weight stays consistent. Keep filled surfaces and shared marks intact.
`resources/pith-minimal-file-icons/artwork.mjs` defines Minimal's compact
drawings on the UI pack's 24-unit grid. Minimal uses closed outlines and
matches Facet's flat ends and rounded joins. Letter tiles
retain a light tint. The
`sharedMarks` set keeps existing logos such as Python, React and Go intact in
both packs. Minimal uses a folded page with a white monogram for Word, Excel,
PowerPoint and RTF, and a lighter notebook for Jupyter. Both packs use a Z on
an archive box for ZIP. When adding a file type, provide a Minimal drawing or
explicitly list its shared mark. Offline preparation checks coverage before
writing the packs to `src/renderer/public/file-icons/{pith,minimal,minimal-contour,minimal-dsh}/`.

Each SVG contains light and dark colors. The embedding element's color scheme
selects the palette, keeping the same URL and image node when the app theme changes.

`lib/pith-file-icons.map.json` defines exact names, extensions and the generic
file. Matching ignores case and checks the basename before suffixes, longest
first. For example, `package.json` uses the package drawing, `index.d.ts` uses
the declaration drawing and `archive.tar.gz` uses the tar drawing. A `.key`
file uses Keynote except for explicit key names such as `private.key`.

Pith inherits additional developer filenames and suffixes from the pinned
Material map. The `categories` table translates its labels to Pith drawings.
Matching labels share the same name. Other inherited names use the configuration
drawing and other inherited suffixes use the code drawing. Explicit Pith
entries override inherited entries with the same key. File preview routing
is independent of these associations.

## Material and Untitled UI fallback

Build with `VITE_PITH_FILE_ICON_FAMILY=untitled-ui npm run build` (or `npm run dev`).
This lookup gives source files, developer settings and project documentation
the artwork from `material-file-icons` 2.4.0. Its map includes Markdown, MDX,
reStructuredText and AsciiDoc, plus dedicated drawings for names such as README,
CHANGELOG, CONTRIBUTING and LICENSE. It matches case-insensitive exact names,
narrow filename patterns and then extensions from longest to shortest. To refresh
the Material map from the pinned dependency, run `node scripts/generate-material-file-icons.mjs`.
[Material File Icons](https://github.com/simonnilsson/material-file-icons)

Other files use the matching format or category from `@untitledui/file-icons`
0.0.9. Its generic empty document covers unknown types. The offline preparation
step renders its light and dark artwork into a single themed SVG per icon.
An even inset brings its visible size closer to Material's within the shared
cells. Stronger outlines and internal strokes keep the shapes legible at 16px,
and slightly taller, heavier lettering makes the format badges easier to read.
Both licenses ship with the prepared icons. File previews
continue to use the shared preview routing table. [Untitled UI file icons](https://www.untitledui.com/resources/file-icons)

## Tabler fallback

Build with `VITE_PITH_FILE_ICON_FAMILY=tabler npm run build` (or `npm run dev`)
to restore Tabler Outline. Its 24-unit drawings with
2-unit round strokes use Pith's own light/dark palette. The original artwork,
license, and color values are under `resources/tabler-file-icons/`, and the
settings used to remap Unfancy categories and add Pith format and filename
associations are in `lib/tabler-file-icons.map.json`.

## Unfancy fallback

Build with `VITE_PITH_FILE_ICON_FAMILY=unfancy npm run build` to restore Unfancy
Lucide. `npm run dev` accepts the same flag. Its associations,
original Lucide SVGs, palette and licenses are still used to prepare the assets
under `unfancy-lucide/`. [Unfancy file icons upstream](https://github.com/alexesprit/vscode-unfancy-file-icons/tree/906c780ee0e0a3671535bddf1576cdcac2f91b3d)

## Pierre fallback

Build with `VITE_PITH_FILE_ICON_FAMILY=pierre npm run build` to restore the
native Pierre artwork. The same flag works with `npm run dev`. Prepared assets load
from `pierre/` with the original Pith associations, light/dark palette and custom artwork.

The native snapshot is from `@pierre/trees` 1.0.0-beta.4 and preserves its
paths, viewports and opacity in `resources/pierre-icons/`. Bearded artwork
and associations are available in `resources/bearded-icons/` and
`lib/file-icons.map.json`.

### Application additions and overrides

`resources/pierre-icons-extensions/` keeps six application SVGs separately from
the upstream snapshot: PDF, documents, spreadsheets, presentations, audio and
video. They adapt Pierre's 16px document silhouette and use its palette with
40% opacity backgrounds and solid format marks. Document/Office variants use
red, blue, green and orange; audio and video use purple and indigo.

The `python.svg` override pairs `PY` lettering with the
curved TypeScript tile. It uses the upstream Python blue palette.

The same directory holds `sass.svg`, a separately drawn upright curved S with
central symmetry about the 16px canvas centre. It keeps the upstream Sass
palette and the Sass/SCSS associations.

The `zip.svg` override uses an orange folder with a horizontal zipper spanning
its width.

`lib/pierre-file-icons.extensions.json` owns their extension associations and
palette token selections; an icon listed in `colors` also selects its local
source SVG. These associations override the Pierre snapshot's
generic entries, including replacing the table drawing for Office/OpenDocument
spreadsheets; CSV/TSV retain the table icon. Exact filenames still take
precedence. Ambiguous source/key suffixes such as `ts`, `mts`,
`dot` and `key` are not claimed as media
or Office formats. Icon associations do not change file preview support.

Offline preparation copies the additions and overrides to the generated `pierre/`
directory and ships `EXTENSIONS-NOTICE.txt` alongside the upstream Apache-2.0
license/notices. Upstream refresh only replaces the Pierre snapshot and map;
it leaves these application sources, associations and colors intact.

## Refreshing snapshots

These commands refresh snapshots and prepare the local assets.

```sh
npm run icons:file-types
node scripts/generate-material-file-icons.mjs
node scripts/generate-tabler-file-icons.mjs
node scripts/generate-unfancy-file-icons.mjs
node scripts/generate-pierre-file-icons.mjs
node scripts/prepare-file-icons.mjs
```

The Tabler importer verifies its pinned npm archive's SHA-512 integrity and
copies the Outline SVGs named by the app's map. The Unfancy importer pins the source revision and verifies the Lucide SVG
archive's SHA-512 integrity. The Pierre importer verifies its published archive's SHA-512
integrity before extracting its file artwork, complete-set associations and
palette. It also accepts an unpacked package directory as its first argument
for an offline refresh. A version change requires reviewing the archive pin,
source format and resulting snapshot. Commit the source snapshots and lookup
maps, including upstream licenses and notices; leave generated public assets
out of version control.

The `icons` suite checks cold starts with obsolete appearance settings,
filename associations, file link prefixes, painted heights, theme colors, card
sizes and all packaged assets through local `file://` URLs. It compares all four
Pith sets at 16px and 18px, including shared logo pixels. For Pith and Untitled UI
it also checks theme colors in System mode and when app and system themes disagree.
Use the same family flags for the build and the test command. Set
`PI_ICONS_SCREENSHOT_DIR` to retain light/dark galleries for visual
review, including focused document/media galleries. Run the affected file-pane
suites as described in [testing](testing.md).
