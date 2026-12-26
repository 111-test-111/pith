/** Real SVG adapter/interaction checks in isolated Electron. No SDK or user data.
 * PI_ICONS_SCREENSHOT_DIR retains the light/dark icon and control galleries.
 *
 * Exercises Pith Facet and alternate UI glyphs, Pith file artwork and the retained file packs. */
import assert from 'node:assert/strict'
import { fileIconFamily, interfaceIconFamily as familyFor, pithIconCut } from './lib/icon-families.mjs'
import { spawn } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import electron from 'electron'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(tmpdir(), 'pith-icons-'))
const fixturePath = '/__icons_check.html'
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const source = await readFile(join(repo, 'src/renderer/src/lib/icons.tsx'), 'utf8')
const expectedNames = [...source.matchAll(/^export const (\w+) = .*createIcon\(/gm)].map(match => match[1]).sort()
const providersSource = await readFile(join(repo, 'src/renderer/src/components/app/ProviderIcon.tsx'), 'utf8')
const providerMap = providersSource.match(/const PROVIDER_ICONS[^=]+=[^{]*\{([\s\S]+?)\n\}/)[1]
const providers = [...providerMap.matchAll(/^  (?:'([^']+)'|([\w]+)): /gm)].map(match => match[1] || match[2])

const keycapNames = ['Command', 'Option', 'Control', 'Shift', 'Backspace', 'KeyArrowLeft', 'KeyArrowRight', 'KeyArrowUp', 'KeyArrowDown']
const remixFallbackNames = new Set(['LicensePin', 'LinkForward'])
const brandViewBox = '100 100 600 600'
const legacyPinNames = new Set(['Pin', 'PinLocation', 'PinOff'])
const legacyLayoutNames = new Set(['DiffSideBySide', 'DiffStacked'])

// Tool rows: two bundled extensions deliberately draw ONE glyph for the whole
// family instead of one per tool, and the folded `context` group wears the same
// mark as its rows. A per-tool glyph creeping back in is the regression here.
const toolIcons = await readFile(join(repo, 'src/renderer/src/lib/tool-icons.tsx'), 'utf8')
assert.match(toolIcons, /^  agent: Subagent,$/m, 'the agent tool uses the shared subagent glyph')
assert.match(toolIcons, /^  read: BookOpenCheck,$/m, 'the read tool uses the shared read glyph')
const ctxRows = [...toolIcons.matchAll(/^  (ctx_\w+): (\w+),$/gm)]
assert.equal(ctxRows.length, 11, 'the context family keeps one row per ctx_* tool')
assert.ok(ctxRows.every(([, , glyph]) => glyph === 'Columns3Cog'), 'every ctx_* row draws the context family glyph: ' + JSON.stringify(ctxRows))
const lensGlyphs = new Set(['lens_diagnostics', 'lens_diagnostic_mark', 'symbol_search', 'read_symbol', 'read_enclosing', 'lsp_navigation', 'project_report', 'module_report', 'effective_config', 'pi_lens_activate_tools', 'ast_grep_search', 'ast_grep_replace', 'ast_grep_outline'].map((name) => new RegExp('^  ' + name + ': (\\w+),$', 'm').exec(toolIcons)?.[1]))
assert.deepEqual([...lensGlyphs], ['Codesandbox'], 'pi-lens draws one glyph for every one of its tools')
const categories = await readFile(join(repo, 'src/renderer/src/lib/tool-categories.ts'), 'utf8')
assert.match(categories, /icon: Columns3Cog,\n    prefix: 'ctx_'/, 'the folded context group wears the family glyph')

const rendererRoot = join(repo, 'src/renderer/src')
for (const file of await readdir(rendererRoot, { recursive: true })) {
  if (!/\.tsx?$/.test(file)) continue
  const contents = await readFile(join(rendererRoot, file), 'utf8')
  assert.doesNotMatch(contents, /from\s*['"](?:lucide-react|@phosphor-icons\/react|@iconify\/react)['"]/, file + ': glyphs use the shared adapter')
  if (file !== 'lib/icons.tsx') assert.doesNotMatch(contents, /from\s*['"]lucide['"]/, file + ': Lucide imports stay in the adapter')
  if (file !== 'lib/icons.tsx') assert.doesNotMatch(contents, /from\s*['"]@remixicon\//, file + ': Remix imports stay in the adapter')
  if (!['lib/icons.tsx', 'lib/brand-icons.ts', 'lib/keycap-artwork.ts'].includes(file)) {
    assert.doesNotMatch(contents, /from\s*['"]@hugeicons\//, file + ': Hugeicons imports stay in the adapter')
  }
}
const fileMap = JSON.parse(await readFile(join(repo, 'src/renderer/src/lib/file-icons.map.json'), 'utf8'))
const pierreMap = JSON.parse(await readFile(join(repo, 'src/renderer/src/lib/pierre-file-icons.map.json'), 'utf8'))
const pierreExtensions = JSON.parse(await readFile(join(repo, 'src/renderer/src/lib/pierre-file-icons.extensions.json'), 'utf8'))
const unfancyMap = JSON.parse(await readFile(join(repo, 'src/renderer/src/lib/unfancy-file-icons.map.json'), 'utf8'))
const unfancyArtwork = JSON.parse(await readFile(join(repo, 'resources/unfancy-file-icons/artwork.json'), 'utf8'))
const unfancyCategories = [...new Set([unfancyMap.default, ...Object.values(unfancyMap.names), ...Object.values(unfancyMap.extensions)])]
const tablerTheme = JSON.parse(await readFile(join(repo, 'src/renderer/src/lib/tabler-file-icons.map.json'), 'utf8'))
const tablerPalette = JSON.parse(await readFile(join(repo, 'resources/tabler-file-icons/palette.json'), 'utf8'))
const tablerArtwork = Object.keys(tablerTheme.icons)
const dshMap = JSON.parse(await readFile(join(repo, 'src/renderer/src/lib/dsh-file-icons.map.json'), 'utf8'))
const dshArtwork = Object.keys(JSON.parse(await readFile(join(repo, 'resources/dsh-file-icons/artwork.json'), 'utf8')))
assert.equal(dshArtwork.length, 59, 'DSH includes 48 code drawings and all 11 traditional glyphs')
const pithMap = JSON.parse(await readFile(join(repo, 'src/renderer/src/lib/pith-file-icons.map.json'), 'utf8'))
const pithArtwork = [...new Set([pithMap.default, ...Object.values(pithMap.names), ...Object.values(pithMap.extensions)])]
const untitledMap = JSON.parse(await readFile(join(repo, 'src/renderer/src/lib/untitled-ui-file-icons.map.json'), 'utf8'))
const materialMap = JSON.parse(await readFile(join(repo, 'src/renderer/src/lib/material-file-icons.map.json'), 'utf8'))
const untitledArtwork = [...new Set([untitledMap.default, ...Object.values(untitledMap.names), ...Object.values(untitledMap.extensions)])]
const materialArtwork = [...new Set([...Object.values(materialMap.names), ...Object.values(materialMap.extensions), ...materialMap.globs.map(rule => rule.i)])]
const fileArtwork = [...new Set([fileMap.default, ...Object.values(fileMap.names), ...Object.values(fileMap.extensions)])]
const pierreArtwork = [...new Set([pierreMap.default, ...Object.values(pierreMap.names), ...Object.values(pierreMap.extensions), ...Object.values(pierreExtensions.extensions)])]
const fileSamples = [
  ['index.ts', 'typescript', 'src', 'brand-typescript'], ['App.tsx', 'react', 'template', 'brand-react'], ['index.mjs', 'javascript', 'src', 'brand-javascript'],
  ['README.md', 'markdown', 'info', 'info-circle'], ['notes.md', 'markdown', 'markdown', 'markdown'], ['package.json', 'json', 'package', 'brand-npm'],
  ['tsconfig.json', 'json', 'config', 'file-settings'], ['styles.css', 'css', 'stylesheet', 'brand-css3'], ['styles.scss', 'sass', 'stylesheet', 'brand-sass'], ['script.py', 'python', 'src', 'brand-python'],
  ['main.rs', 'rust', 'src', 'brand-rust'], ['Dockerfile', 'docker', 'config', 'brand-docker'], ['report.pdf', 'pith-pdf', 'pdf', 'file-type-pdf'],
  ['proposal.docx', 'pith-document', 'doc', 'file-word'], ['legacy.doc', 'pith-document', 'doc', 'file-word'],
  ['macro.docm', 'pith-document', 'doc', 'file-word'], ['writing.odt', 'pith-document', 'doc', 'file-word'], ['rich.rtf', 'pith-document', 'doc', 'file-word'],
  ['budget.xlsx', 'pith-spreadsheet', 'sheet', 'file-spreadsheet'], ['legacy.xls', 'pith-spreadsheet', 'sheet', 'file-spreadsheet'],
  ['macro.xlsm', 'pith-spreadsheet', 'sheet', 'file-spreadsheet'], ['budget.ods', 'pith-spreadsheet', 'sheet', 'file-spreadsheet'],
  ['slides.pptx', 'pith-presentation', 'doc', 'presentation-analytics'], ['legacy.ppt', 'pith-presentation', 'doc', 'presentation-analytics'], ['slides.odp', 'pith-presentation', 'doc', 'presentation-analytics'],
  ['recording.mp3', 'pith-audio', 'media', 'file-music'], ['sound.wav', 'pith-audio', 'media', 'file-music'],
  ['lossless.flac', 'pith-audio', 'media', 'file-music'], ['speech.opus', 'pith-audio', 'media', 'file-music'], ['podcast.m4a', 'pith-audio', 'media', 'file-music'],
  ['clip.mp4', 'pith-video', 'media', 'movie'], ['take.mov', 'pith-video', 'media', 'movie'], ['recording.webm', 'pith-video', 'media', 'movie'],
  ['footage.mkv', 'pith-video', 'media', 'movie'], ['legacy.avi', 'pith-video', 'media', 'movie'],
  ['C:\\reports\\季度总结.PDF', 'pith-pdf', 'pdf', 'file-type-pdf'], ['private.key', 'default', 'file', 'file'], ['graph.dot', 'default', 'file', 'file'],
  ['photo.png', 'image', 'image', 'photo'], ['archive.tar.gz', 'zip', 'archive', 'file-zip'], ['font.woff2', 'font', 'font', 'file-typography'],
  ['src/index.d.ts', 'typescript', 'headers', 'file-code-2'], ['src/index.test.ts', 'typescript', 'test', 'test-pipe'],
  ['C:\\project\\PACKAGE.JSON', 'json', 'package', 'brand-npm'], ['.eslintrc', 'eslint', 'config', 'file-settings'],
  ['unknown.custom', 'default', 'file', 'file'], ['constructor', 'default', 'file', 'file'], ['file.__proto__', 'default', 'file', 'file']
]
const additionSamples = ['report.pdf', 'proposal.docx', 'budget.xlsx', 'slides.pptx', 'recording.mp3', 'clip.mp4']
const markdownLinks = additionSamples.map((path, index) => {
  const href = index === 0 ? `${path}#L2` : index === 1 ? `file:///fixture/${path}` : path
  return `[${path}](${href})`
}).join(' · ')
const summaryFiles = ['proposal.docx', 'slides.pptx']
const summaryText = `Reviewed the proposal.\n\n<read-files>\n${summaryFiles[0]}\n</read-files>\n\n<modified-files>\n${summaryFiles[1]}\n</modified-files>`
const tablerSamples = [
  ['Quarterly.pages', 'file-pencil'], ['books.epub', 'book-2'], ['notes.numbers', 'file-spreadsheet'],
  ['dialogue.srt', 'subtitles'], ['release.iso', 'disc'], ['photo.cr3', 'camera'], ['model.3mf', 'file-3d'],
  ['predictions.parquet', 'columns-3'], ['cities.geojson.json', 'map-pin'], ['letter.eml', 'mail'],
  ['calendar.ics', 'calendar-event'], ['contact.vcf', 'address-book'], ['drawing.svg', 'file-vector'],
  ['dashboard.pbix', 'file-report'], ['script.mts', 'brand-typescript'], ['library.d.cts', 'file-code-2']
]
const pithSamples = [
  ['index.ts', 'ts'], ['App.tsx', 'tsx'], ['index.js', 'js'], ['index.mjs', 'js'], ['index.cjs', 'js'], ['Card.jsx', 'jsx'],
  ['src/index.d.ts', 'dts'], ['App.test.tsx', 'test'], ['main.go', 'go'], ['migration.sql', 'sql'], ['demo.ipynb', 'ipynb'],
  ['script.py', 'py'], ['main.rs', 'rust'], ['styles.css', 'css'], ['styles.scss', 'sass'], ['Home.vue', 'vue'],
  ['package.json', 'pkg'], ['C:\\project\\PACKAGE.JSON', 'pkg'], ['.npmrc', 'npm'], ['.nvmrc', 'node'], ['yarn.lock', 'lock'],
  ['package-lock.json', 'lock'], ['tsconfig.json', 'tsconfig'], ['vite.config.ts', 'vite'], ['.env.local', 'env'],
  ['Dockerfile', 'docker'], ['docker-compose.dev.yml', 'compose'], ['.gitignore', 'git'], ['.gitkeep', 'git'],
  ['README.md', 'md'], ['AGENTS.md', 'agents'], ['CHANGELOG.md', 'changes'], ['LICENSE', 'license'], ['notes.md', 'md'],
  ['report.pdf', 'pdf'], ['proposal.docx', 'doc'], ['budget.xlsx', 'xls'], ['slides.pptx', 'ppt'], ['notes.rtf', 'rtf'], ['deck.key', 'keynote'],
  ['release.zip', 'zip'], ['private.key', 'key'], ['site.crt', 'cert'], ['state.db', 'db'], ['archive.tar.gz', 'tar'], ['data.gz', 'gz'],
  ['photo.png', 'png'], ['drawing.svg', 'svg'], ['font.woff2', 'font'], ['recording.mp3', 'mp3'], ['clip.mp4', 'mp4'],
  ['graph.dot', 'mmd'], ['module.erl', 'code'], ['unknown.custom', 'file'], ['constructor', 'file'], ['file.__proto__', 'file']
]
const dshSamples = [
  ['index.ts', 'typescript'], ['App.tsx', 'react'], ['index.js', 'javascript'], ['src/index.d.ts', 'typescript'],
  ['app.component.ts', 'angular'], ['view.component.html', 'angular'], ['page.html', 'html'],
  ['.env.local.json', 'env'], ['Dockerfile.dev.ts', 'docker'], ['ci.Dockerfile', 'docker'], ['compose.yaml', 'docker'],
  ['C:\\project\\PACKAGE.JSON', 'node'], ['settings.json', 'json'], ['CMakeLists.txt', 'cmake'], ['lib/main.dart', 'dart'],
  ['style.scss', 'code'], ['script.py', 'python'], ['main.rs', 'rust'], ['config.yml', 'yaml'], ['main.kt', 'kotlin'],
  ['README', 'markdown'], ['guide.mdx', 'markdown'], ['photo.png', 'image'], ['report.pdf', 'pdf'],
  ['proposal.docx', 'word'], ['budget.xlsx', 'excel'], ['data.csv', 'excel'], ['slides.pptx', 'ppt'],
  ['clip.mp4', 'video'], ['recording.mp3', 'other'], ['unknown.custom', 'other'], ['constructor', 'other'], ['file.__proto__', 'other']
]
const dshColorSamples = [
  ['App.tsx', '#20232a'], ['guide.mdx', '#4176e6'], ['report.pdf', '#ec1313'],
  ['photo.png', '#8b76f6'], ['unknown.custom', '#cfd3d6']
].map(([path, color]) => [path, [color], [color]])
const minimalColorSamples = [
  ['index.js', ['#a26b0b'], ['#ffd477']],
  ['release.zip', ['#a26b0b'], ['#ffd477']],
  ['demo.ipynb', ['#b8521e'], ['#ffb368']],
  ['report.pdf', ['#ce5057'], ['#ff9899']],
  ['unknown.custom', ['#667889'], ['#afc0d1']]
]
const pithColorSamples = [
  ['index.js', ['#ffe6aa', '#b47a0d'], ['#6d542b', '#ffd477']],
  ['release.zip', ['#f1bb50', '#a5620d'], ['#d8a53c', '#ffd477']],
  ['report.pdf', ['#ce5057'], ['#ff9899']],
  ['unknown.custom', ['#dce4ed', '#667889'], ['#4a535f', '#afc0d1']]
]
// In the split fallback, source and developer docs select Material. General
// formats use Untitled UI's exact or generic drawing.
const materialSamples = [
  ['index.ts', 'typescript'], ['App.tsx', 'react_ts'], ['App.test.tsx', 'test-jsx'], ['index.mjs', 'javascript'],
  ['preview.js', 'javascript'], ['config.json', 'json'], ['main.java', 'java'], ['page.html', 'html'], ['feed.xml', 'xml'],
  ['package.json', 'nodejs'], ['tsconfig.json', 'json'], ['styles.css', 'css'], ['styles.scss', 'sass'],
  ['script.py', 'python'], ['main.rs', 'rust'], ['Dockerfile', 'docker'], ['vite.config.ts', 'vite'],
  ['src/index.d.ts', 'typescript-def'], ['src/index.test.ts', 'test-ts'], ['C:\\project\\PACKAGE.JSON', 'nodejs'],
  ['.eslintrc', 'eslint'], ['.env.local', 'tune'], ['graph.dot', 'uml'], ['migration.sql', 'database'],
  ['AGENTS.md', 'markdown'], ['notes.MARKDOWN', 'markdown'], ['notes.mdown', 'markdown'], ['notes.mdx', 'mdx'],
  ['notes.rst', 'markdown'], ['notes.adoc', 'asciidoc'], ['README.md', 'readme'], ['README.txt', 'readme'],
  ['CHANGELOG.md', 'changelog'], ['CONTRIBUTING.md', 'contributing'], ['security.md', 'lock'], ['LICENSE', 'certificate']
]
const untitledSamples = [
  ['logo.svg', 'svg'], ['drawing.svgz', 'svg'], ['metrics.csv', 'csv'], ['report.pdf', 'pdf'], ['C:\\reports\\季度总结.PDF', 'pdf'],
  ['proposal.docx', 'docx'], ['legacy.doc', 'doc'], ['macro.docm', 'document'], ['writing.odt', 'document'], ['rich.rtf', 'document'], ['Quarterly.pages', 'document'],
  ['budget.xlsx', 'xlsx'], ['legacy.xls', 'xls'], ['macro.xlsm', 'spreadsheets'], ['budget.ods', 'spreadsheets'], ['notes.numbers', 'spreadsheets'],
  ['slides.pptx', 'pptx'], ['legacy.ppt', 'ppt'], ['slides.odp', 'document'],
  ['recording.mp3', 'mp3'], ['sound.wav', 'wav'], ['lossless.flac', 'audio'], ['speech.opus', 'audio'], ['podcast.m4a', 'audio'], ['music.ogg', 'audio'],
  ['clip.mp4', 'mp4'], ['take.mov', 'video'], ['recording.webm', 'video'], ['footage.mkv', 'mkv'], ['legacy.avi', 'avi'],
  ['photo.png', 'png'], ['cover.avif', 'image'], ['archive.zip', 'zip'], ['archive.rar', 'rar'], ['archive.tar.gz', 'empty'],
  ['font.woff2', 'empty'], ['private.key', 'empty'], ['site.crt', 'empty'], ['state.db', 'empty'], ['notes.txt', 'txt'],
  ['unknown.custom', 'empty'], ['constructor', 'empty'], ['file.__proto__', 'empty']
]
const untitledColorSamples = [
  ['report.pdf', ['#D92D20'], ['#F97066']],
  ['C:\\reports\\季度总结.PDF', ['#D92D20'], ['#F97066']],
  ['writing.odt', ['#155EEF'], ['#528BFF']],
  ['unknown.custom', ['#848A95'], ['#8E959F']]
]
const pierreColorSamples = [
  ['index.ts', '26,133,212', '105,177,255'],
  ['script.py', '26,133,212', '105,177,255'],
  ['styles.scss', '211,42,97', '255,103,141'],
  ['report.pdf', '213,44,54', '255,103,98'],
  ['proposal.docx', '26,133,212', '105,177,255'],
  ['budget.xlsx', '25,159,67', '94,204,113'],
  ['slides.pptx', '212,118,40', '255,163,89'],
  ['recording.mp3', '166,49,190', '213,104,234'],
  ['clip.mp4', '105,58,207', '157,106,251'],
  ['archive.tar.gz', '212,118,40', '255,163,89']
]
const filePack = fileIconFamily()
const usesSplitPacks = filePack === 'untitled-ui'
const usesPithMap = filePack === 'pith' || filePack.startsWith('minimal')
const compositedColors = filePack === 'dsh' ? dshColorSamples : filePack.startsWith('minimal') ? minimalColorSamples : filePack === 'pith' ? pithColorSamples : usesSplitPacks ? untitledColorSamples : null
const activeFileSamples = filePack === 'dsh' ? dshSamples : usesPithMap ? pithSamples : usesSplitPacks ? [...materialSamples, ...untitledSamples] : fileSamples.map(([path, pierre, unfancy, tabler]) => [
  path, filePack === 'tabler' ? tabler : filePack === 'unfancy-lucide' ? unfancy : pierre
])
if(filePack === 'tabler') activeFileSamples.push(...tablerSamples)
const samplePaths = activeFileSamples.map(([path]) => path)
const expectedFileNames = activeFileSamples.map(([, icon]) => icon)
const expectedFileIcon = new Map(activeFileSamples)
const materialNames = new Set(materialSamples.map(([path])=>path))
function expectedArtwork(path) {
  const family = usesSplitPacks && materialNames.has(path) ? 'material-file-icons' : filePack
  return { family, src: `./file-icons/${family}/${expectedFileIcon.get(path)}.svg` }
}
const rgb = hex => hex.slice(1).match(/../g).map(channel => parseInt(channel, 16)).join(',')
const themeColorSamples = compositedColors ? [] : filePack === 'pierre' ? pierreColorSamples : pierreColorSamples.map(([path]) => {
  const icon = expectedFileIcon.get(path)
  const { light, dark } = filePack === 'tabler' ? tablerPalette[tablerTheme.icons[icon].color] : unfancyArtwork[icon]
  return [path, rgb(light), rgb(dark)]
})
const uiFamily = familyFor()
const cut = pithIconCut()
const pithNames = { contour: 'Pith Contour', 'contour-ink': 'Pith Contour Ink', facet: 'Pith Facet', minimal: 'Pith Minimal' }
const uiPackNames = { dsh: 'DSH Icon', pith: pithNames[cut], tabler: 'Tabler Outline', lucide: 'Lucide', remix: 'Remix', hugeicons: 'Hugeicons Stroke Rounded' }
const filePackNames = { dsh: 'DeepSeek Harness', 'minimal-contour': 'Minimal for Contour', 'minimal-dsh': 'Minimal for Facet', minimal: 'Pith Minimal', pith: 'Pith Soft Geometry', 'untitled-ui': 'Untitled UI + Material File Icons', tabler: 'Tabler Outline', 'unfancy-lucide': 'Unfancy file icons (Lucide)', pierre: 'Pierre Icons' }

// Each pack keeps its optical scale on the 24-unit canvas.
const ICON_VIEW_BOX = '0 0 24 24'
const OPTICAL = { min: 8, max: 24 }

const fixture = `<!doctype html><html><head><style>
body{margin:0!important}main{padding:20px;max-width:1200px;margin:auto}h2{font-size:14px;margin:0 0 12px}
#gallery,#file-types{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:8px}
#file-additions{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px}
.cell{height:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}
.samples{display:flex;align-items:center;gap:10px}.label{font-size:10px;opacity:.65}
.row{display:flex;gap:20px;align-items:center;margin:16px 0}#brands{display:flex;flex-wrap:wrap;gap:14px}
</style></head><body><div id="root"></div><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';
import * as icons from '/src/lib/icons.tsx';
import {Checkbox} from '/src/components/motion/checkbox.tsx';
import {Input} from '/src/components/motion/input.tsx';
import {Button,StatefulButton} from '/src/components/motion/button';
import {Loader} from '/src/components/motion/loader.tsx';
import {TodoList} from '/src/components/agents/todo-list.tsx';
import {PromptInput} from '/src/components/agents/prompt-input.tsx';
import {ProviderIcon} from '/src/components/app/ProviderIcon.tsx';
import {FileTypeIcon} from '/src/components/app/FileTypeIcon.tsx';
import {fileIconName} from '/src/lib/file-icons.ts';
import {FileAttachmentCard} from '/src/components/app/FileAttachmentCard.tsx';
import {PresentedFiles} from '/src/components/app/PresentedFiles.tsx';
import {SummaryRow} from '/src/components/app/SummaryRow.tsx';
import {Markdown} from '/src/lib/markdown.tsx';
import {FileNavigationProvider} from '/src/lib/file-navigation.tsx';
import {PithIcon} from '/src/components/app/PithIcon.tsx';
import {ShortcutKeys} from '/src/components/app/ShortcutKeys.tsx';
import {UI_ICON_SIZE,FILE_ICON_SIZE} from '/src/lib/icon-metrics.ts';
import {I18nProvider,useI18n} from '/src/i18n/index.tsx';
import {ThemeProvider,useTheme} from 'next-themes';
import {AppearanceSection} from '/src/components/app/settings/AppearanceSection.tsx';
import {initCornerStyle} from '/src/lib/corner-style.ts';
import '/src/styles.css';
initCornerStyle();
const h=React.createElement;const providers=${JSON.stringify(providers)};const samplePaths=${JSON.stringify(samplePaths)};const additionSamples=${JSON.stringify(additionSamples)};
window.fileIconName=fileIconName;
function Fixture(){
 const {theme,setTheme}=useTheme();window.fixtureTheme=theme;window.setFixtureTheme=setTheme;
 const {setLocale}=useI18n();window.setLocale=setLocale;
 const [checked,setChecked]=React.useState(false),[mixed,setMixed]=React.useState(false),[appearance,setAppearance]=React.useState(false);
 const ref=React.useRef(null);window.controls={setChecked,setMixed,setAppearance};
 React.useEffect(()=>{window.iconRef=ref;window.fixtureReady=true},[]);
 return h('main',null,
 h('h2',null,${JSON.stringify(uiPackNames[uiFamily])}+' · 16 / 18 / 20 px'),
 h('div',{id:'gallery'},${JSON.stringify(expectedNames)}.map(name=>h('div',{key:name,className:'cell'},
   h('div',{className:'samples'},...Object.values(UI_ICON_SIZE).map(size=>h(icons[name],{key:size,size,'data-sample':name,'data-size':size}))),h('span',{className:'label'},name)))),
 h('div',{className:'row'},h('div',{id:'checkbox'},h(Checkbox,{checked,indeterminate:mixed,onCheckedChange:setChecked,label:'Checkbox'})),
 h(Input,{success:true,defaultValue:'Input success','aria-label':'Success example'}),
 h(StatefulButton,{state:'loading'},'Save'),h(Loader,{size:24,label:'Working'})),
 h('div',{className:'row'},h(Button,{id:'props-button',variant:'outline'},h(icons.Search,{ref,id:'props-icon',size:48,className:'text-primary',strokeWidth:3,absoluteStrokeWidth:true,'aria-label':'Search example'})),
 h(icons.Check,{id:'css-icon',size:48,className:'size-4 text-primary'}),
 h(icons.Search,{id:'default-icon'}),
 h('div',{style:{width:420}},h(TodoList,{title:'Task states',defaultOpen:true,items:[
 {id:'pending',title:'Pending',status:'pending'},
 {id:'running',title:'In progress',status:'in-progress',progress:42},
 {id:'complete',title:'Completed',status:'completed'},
 {id:'cancelled',title:'Cancelled',status:'cancelled'}]})),
 h('div',{style:{width:300}},h(TodoList,{title:'Complete',defaultOpen:true,items:[{id:'done',title:'Finished',status:'completed'}]}))),
 h('h2',null,'File types · '+${JSON.stringify(filePackNames[filePack])}+' · 16px trees/tabs / 18px cards'),h('div',{id:'file-types'},...samplePaths.map(path=>h('div',{key:path,className:'cell'},h('div',{className:'samples'},...Object.keys(FILE_ICON_SIZE).map(variant=>h(FileTypeIcon,{key:variant,path,variant}))),h('span',{className:'label'},path.split(/[\\\\/]/).pop())))),
 h('div',{className:'row'},h(FileAttachmentCard,{path:'/fixture/report.pdf',label:'report.pdf',onRemove:()=>{}}),h(PresentedFiles,{files:[{path:'/fixture/recording.mp3',size:120}]})),
 h('h2',null,'Document and media additions · 16px trees/tabs / 18px cards'),
 h('div',{id:'file-additions'},...additionSamples.map(path=>h('div',{key:path,className:'cell'},h('div',{className:'samples'},...Object.keys(FILE_ICON_SIZE).map(variant=>h(FileTypeIcon,{key:variant,path,variant}))),h('span',{className:'label'},path)))),
 h(FileNavigationProvider,{cwd:'/fixture',openFile:target=>{window.openedIconLink=target}},
   h('div',{id:'file-links'},h(Markdown,null,${JSON.stringify(markdownLinks)})),
   h('div',{id:'summary-file-links'},h(SummaryRow,{kind:'branch',status:'success',summary:${JSON.stringify(summaryText)}}))),
 h('h2',null,'Custom branding · Pi/Pith'),h('div',{id:'app-brands',className:'row'},h(PithIcon,{className:'size-10'}),h(PithIcon,{variant:'mark',className:'size-10 text-primary'})),
 h('h2',null,'Primary actions · send / queue / stop'),h('div',{id:'primary-actions',className:'row'},
   h('div',{style:{width:384,flexShrink:0}},h(PromptInput,{defaultValue:'Send example',onSubmit:text=>{window.sent=text}})),
   h('div',{style:{width:384,flexShrink:0}},h(PromptInput,{loading:true,defaultValue:'Queue example',onQueueSubmit:text=>{window.queued=text}})),
   h('div',{style:{width:384,flexShrink:0}},h(PromptInput,{loading:true,onStop:()=>{window.stopPressed=true}}))),
 h('div',{id:'keycaps',className:'row'},h(ShortcutKeys,{binding:'Control+Alt+Shift+Mod+Backspace',mac:true})),
 h('div',{id:'compact-keycaps',className:'row'},h(ShortcutKeys,{binding:'Control+Alt+Shift+Mod+Backspace',mac:true,compact:true})),
 h('div',{id:'portable-keycaps',className:'row'},h(ShortcutKeys,{binding:'Alt+Shift+Mod+Backspace',mac:false})),
 h('div',{id:'keycap-examples',className:'row',style:{flexWrap:'wrap'}},
   h(ShortcutKeys,{binding:'Mod+Shift+KeyM',mac:true}),
   h(ShortcutKeys,{binding:'Control+Alt+Mod+Shift+KeyW',mac:true}),
   h(ShortcutKeys,{binding:'Mod+ArrowLeft',mac:true}),
   h(ShortcutKeys,{binding:'Mod+Alt+Shift+KeyM',mac:false})),
 h('h2',null,'Provider brands · bundled SVG'),h('div',{id:'brands'},...providers.map(providerId=>h(ProviderIcon,{key:providerId,providerId,size:22}))),
 appearance?h('section',{id:'appearance'},h(AppearanceSection,{accent:'',onAccentChange:()=>{}})):null);
}
createRoot(document.getElementById('root')).render(h(ThemeProvider,{attribute:'class',defaultTheme:'system',enableSystem:true,disableTransitionOnChange:true},h(I18nProvider,null,h(Fixture))));
</script></body></html>`

let server, child, ws
try {
  server = await createServer({ configFile:false,root:join(repo,'src/renderer'),logLevel:'error',cacheDir:join(temporary,'vite'),
    resolve:{alias:{'@':join(repo,'src/renderer/src')}},plugins:[react({ exclude: /(?:node_modules|\/vite\/deps\/)/ }),tailwindcss(),{
      name:'icons-fixture',configureServer(server){server.middlewares.use(fixturePath,async(_req,res,next)=>{
        try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(fixturePath,fixture))}catch(error){next(error)}
      })}
    }],server:{host:'127.0.0.1',port:0,fs:{allow:[repo]}}
  })
  await server.listen()
  const main=join(temporary,'main.cjs')
  const url=`http://127.0.0.1:${server.httpServer.address().port}${fixturePath}`
  // Native theme changes exercise Chromium's actual system preference without a CDP
  // prefers-color-scheme override that could also force the embedded SVG media query.
  await writeFile(main,`const {app,BrowserWindow,nativeTheme}=require('electron');
const {createInterface}=require('node:readline');
app.setPath('userData',${JSON.stringify(join(temporary,'profile'))});
app.commandLine.appendSwitch('remote-debugging-port','0');
app.whenReady().then(()=>{
  createInterface({input:process.stdin}).on('line',theme=>{
    if(theme==='light'||theme==='dark')nativeTheme.themeSource=theme;
  });
  const w=new BrowserWindow({width:1240,height:1250,show:false,webPreferences:{backgroundThrottling:false}});
  w.loadURL(${JSON.stringify(url)});
});
app.on('window-all-closed',()=>app.quit());`)
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE
  child=spawn(electron,[main],{env,stdio:['pipe','ignore','pipe']})
  const endpoint=await new Promise((resolve,reject)=>{
    let output='';const timer=setTimeout(()=>reject(Error(output||'Debugger timeout')),15000)
    child.once('exit',code=>{clearTimeout(timer);reject(Error('Electron exited: '+code))})
    child.stderr.on('data',chunk=>{output+=chunk;const match=/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(output);if(match){clearTimeout(timer);resolve('http://127.0.0.1:'+match[1])}})
  })
  let page
  for(let i=0;i<100&&!page;i++){page=(await(await fetch(endpoint+'/json/list')).json()).find(p=>p.type==='page');if(!page)await pause(50)}
  assert(page,'Electron page created')
  ws=new WebSocket(page.webSocketDebuggerUrl)
  await new Promise(resolve=>ws.addEventListener('open',resolve,{once:true}))
  let sequence=0;const pending=new Map();const exceptions=[]
  ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id)}})
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,m=>m.error?reject(m.error):resolve(m.result));ws.send(JSON.stringify({id,method,params}))})
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value}
  await send('Runtime.enable')
  await send('Page.enable')
  const navigate = async (method, params) => {
    let onMessage
    const loaded = new Promise(resolve => {
      onMessage = event => { if (JSON.parse(event.data).method === 'Page.loadEventFired') resolve() }
    })
    ws.addEventListener('message', onMessage)
    try {
      const result = await send(method, params)
      if (result.errorText) throw new Error(result.errorText)
      await loaded
    } finally {
      ws.removeEventListener('message', onMessage)
    }
  }
  let ready=false
  for(let i=0;i<240&&!ready;i++){ready=await evaluate('!!window.fixtureReady');if(!ready)await pause(50)}
  assert(ready,'Fixture mounted: '+JSON.stringify(exceptions))
  const waitFor = async expression => {
    for(let i=0;i<240;i++){
      if(await evaluate(`Boolean(${expression})`))return
      await pause(50)
    }
    throw new Error('Fixture did not settle: '+expression+'; '+JSON.stringify(exceptions))
  }

  const gallery=async()=>evaluate(`Array.from(document.querySelectorAll('#gallery svg[data-size="18"]'), svg => {
    const box=svg.getBBox();
    const viewBox=svg.getAttribute('viewBox');
    const drawing=[...svg.querySelectorAll('path,circle,rect,line,polyline,polygon,ellipse')];
    return {name:svg.dataset.sample,family:svg.dataset.iconFamily,width:svg.getBoundingClientRect().width,height:svg.getBoundingClientRect().height,
      viewBox,hidden:svg.getAttribute('aria-hidden'),fill:svg.getAttribute('fill'),stroke:svg.getAttribute('stroke'),weight:svg.getAttribute('stroke-width'),
      strokes:[...svg.querySelectorAll('[stroke]')].map(node=>({color:node.getAttribute('stroke'),width:node.getAttribute('stroke-width')})),
      followsColor:drawing.every(node=>{
        const ink=getComputedStyle(node)
        return (ink.stroke==='none'?ink.fill:ink.stroke)===getComputedStyle(svg).color
      }),
      reads:drawing.every(node=>getComputedStyle(node).stroke===getComputedStyle(svg).color),paths:drawing.length,
      inkLongSide:Math.max(box.width,box.height)*24/Number(viewBox.split(' ')[2]),box:[box.x,box.y,box.width,box.height],html:svg.outerHTML,
      drawing:svg.innerHTML};
  })`)
  const rendered=await gallery()
  const assertGallery = rendered => {
    assert.deepEqual(rendered.map(icon=>icon.name).sort(),expectedNames,'every export renders in '+uiFamily)
    for(const icon of rendered){
      const keyboard = keycapNames.includes(icon.name)
      const brand = icon.name === 'PiMark'
      const legacyPin = uiFamily === 'hugeicons' && legacyPinNames.has(icon.name)
      const legacyLayout = uiFamily === 'hugeicons' && legacyLayoutNames.has(icon.name)
      let family = uiFamily
      if (keyboard) family = 'lucide-keycap'
      else if (brand || legacyPin || legacyLayout) family = 'app-artwork'
      else if (uiFamily === 'remix' && remixFallbackNames.has(icon.name)) family = 'hugeicons'
      assert.equal(icon.width,18,icon.name+': width')
      assert.equal(icon.height,18,icon.name+': height')
      assert.equal(icon.family,family,icon.name+': active family')
      assert.equal(icon.hidden,'true',icon.name+': is decorative by default')
      if(brand || legacyPin){
        assert.equal(icon.viewBox,brand ? brandViewBox : '0 0 256 256',icon.name+': keeps its own filled artwork canvas')
        assert.equal(icon.fill,'currentColor',icon.name+': filled artwork follows the text colour')
        assert.equal(icon.stroke,null,icon.name+': filled artwork adds no stroke')
      }else if(family==='remix'){
        assert.equal(icon.viewBox,ICON_VIEW_BOX,icon.name+": preserves Remix's native canvas")
        assert.equal(icon.fill,'currentColor',icon.name+': preserves filled outlines')
        assert.equal(icon.stroke,'none',icon.name+': does not double-outline filled geometry')
      }else if(family==='pith'||family==='dsh'){
        assert.equal(icon.viewBox,ICON_VIEW_BOX,icon.name+': common canvas')
        assert.equal(icon.fill,'none',icon.name+': stroke drawing')
        assert.ok(Number(icon.weight)>0,icon.name+': visible stroke')
        assert.equal(icon.followsColor,true,icon.name+': lines and filled dots follow the text colour')
      }else if(family==='tabler'||family==='lucide'){
        assert.equal(icon.viewBox,ICON_VIEW_BOX,icon.name+': preserves the native outline canvas')
        assert.equal(icon.fill,'none',icon.name+': preserves stroke artwork')
        assert.equal(icon.weight,'2',icon.name+': uses the native outline stroke weight')
        assert.equal(icon.reads,true,icon.name+': the drawing follows the text colour')
      }else{
        assert.equal(icon.viewBox,ICON_VIEW_BOX,icon.name+': preserves the stroke family canvas')
        assert.equal(icon.fill,'none',icon.name+': preserves stroke artwork')
        assert.ok(icon.strokes.length,icon.name+': has stroke artwork')
        for(const stroke of icon.strokes){
          assert.equal(stroke.color,'currentColor',icon.name+': follows the text colour')
          assert.equal(stroke.width,'1.5',icon.name+': draws the family default weight')
        }
      }
      assert(icon.paths>0,icon.name+': draws real geometry')
      assert(icon.inkLongSide>=OPTICAL.min&&icon.inkLongSide<=OPTICAL.max,icon.name+': ink stays inside the family canvas ('+icon.inkLongSide.toFixed(1)+')')
      assert(icon.box.every(Number.isFinite),icon.name+': valid geometry')
      assert.doesNotMatch(icon.html,/NaN|null/,icon.name+': valid attributes')
    }
  }
  assertGallery(rendered)
  assert.equal(await evaluate('window.iconRef.current===document.querySelector("#props-icon")'),true,'forwards the SVG ref')
  assert.equal(await evaluate('document.querySelector("#props-icon").getAttribute("aria-hidden")'),null,'a named SVG stays accessible')
  assert.equal(await evaluate('document.querySelector("#css-icon").getBoundingClientRect().width'),16,'Tailwind size overrides the SVG size')
  assert.equal(await evaluate('document.querySelector("#default-icon").getBoundingClientRect().width'),18,'normal UI defaults to 18px')
  for(const size of [16,18,20])assert.equal(await evaluate(`Array.from(document.querySelectorAll('#gallery svg[data-size="${size}"]')).every(svg=>svg.getBoundingClientRect().width===${size}&&svg.getBoundingClientRect().height===${size})`),true,size+'px gallery uses the actual canvas size')
  if(uiFamily === 'pith'){
    if (cut === 'facet') {
      // Count only the visible cut. Compact artwork omits some decorative dots.
      const filled = await evaluate(`Array.from(document.querySelectorAll('#gallery [data-icon-family="pith"]'), svg => {
        const marks = [...svg.querySelectorAll('path,rect,circle,ellipse')].filter(mark =>
          mark.getClientRects().length && getComputedStyle(mark).fill !== 'none')
        return [svg.dataset.sample, Number(svg.dataset.size), marks.length]
      })`)
      const standard = {
        AlertCircle: 1, AlertTriangle: 1, CircleAlert: 1, CircleHelp: 1, Columns3Cog: 1,
        DiffSideBySide: 2, DiffStacked: 2, Eye: 1, EyeOff: 1, FlatList: 3, FullAccess: 1,
        HourglassCog: 1, Image: 1, ImageIcon: 1,
        ImagePlus: 1, Info: 1, KeyRound: 1, MoreHorizontal: 3, MoreVertical: 3, MusicNote: 2,
        Notifications: 1, Palette: 3, PenNib: 1, Sparkles: 1, SquareDot: 1, Waypoints: 2
      }
      const compact = { ...standard, ImagePlus: 0, Palette: 2, Sparkles: 0 }
      for (const [name, size, count] of filled) {
        const expected = size === 16 ? compact : standard
        assert.equal(count, expected[name] ?? 0, name + ' at ' + size + 'px: Facet dots are solid and rings stay open')
      }
    }
    // Ink fills the entire house and Minimal
    // closes the base. Probe the painted areas to detect a fallback.
    const homes = await evaluate(`Array.from(document.querySelectorAll('#gallery [data-sample="Home"]'), svg => {
      const painted = (x,y) => Array.from(svg.querySelectorAll('path')).some(path => {
        const point = new DOMPoint(x, y)
        const style = getComputedStyle(path)
        return path.getClientRects().length && (
          (style.stroke !== 'none' && path.isPointInStroke(point)) ||
          (style.fill !== 'none' && path.isPointInFill(point)))
      })
      return [painted(12,9), painted(7,16), painted(12,20.5)]
    })`)
    for (const home of homes) assert.deepEqual(home, [cut === 'contour-ink', cut === 'contour-ink', cut === 'minimal'], uiPackNames.pith + ' body and doorway')
    if (cut === 'minimal' || cut === 'facet') {
      // Both packs use rigid transforms, so stroke radii stay in viewBox units.
      const clipped = await evaluate(`Array.from(document.querySelectorAll('#gallery [data-icon-family="pith"]')).flatMap(svg => {
        const {x,y,width,height} = svg.getBBox()
        const r = Number(svg.getAttribute('stroke-width')) / 2
        const fits = x >= r && y >= r && x+width <= 24-r && y+height <= 24-r
        return fits && Math.max(width,height) >= 8 ? [] : [svg.dataset.sample+' at '+svg.dataset.size+'px']
      })`)
      assert.deepEqual(clipped,[],uiPackNames.pith+' glyphs have visible geometry with room for the stroke')
    }
    if (cut === 'minimal') {
      const samples = await evaluate(`Array.from(document.querySelectorAll('#gallery :is([data-sample="Target"],[data-sample="Rewind"])'), svg => {
        const hit = (x,y) => [...svg.querySelectorAll('path,circle')].some(shape => {
          const p = new DOMPoint(x,y), style = getComputedStyle(shape)
          return shape.getClientRects().length && ((style.fill !== 'none' && shape.isPointInFill(p)) ||
            (style.stroke !== 'none' && shape.isPointInStroke(p)))
        })
        if (svg.dataset.sample === 'Rewind') {
          // The straight shaft encloses a clear channel from the head to the tail.
          return ['Rewind', hit(3,12), hit(21,12), [8,12,16,19].some(x=>hit(x,12)),
            [14,19].every(x=>hit(x,8.5) && hit(x,15.5))]
        }
        return ['Target',hit(12,12),hit(12,3),hit(6,3)]
      })`)
      for (const name of ['Target','Rewind']) assert.equal(samples.filter(([icon])=>icon===name).length,3)
      for (const [name,...hits] of samples) {
        if (name === 'Rewind') assert.deepEqual(hits,[true,true,false,true],'Minimal rewind has a straight hollow shaft')
        else assert.deepEqual(hits,[true,false,true],'Minimal target has a solid centre and open sides')
      }
    }
    // Count painted shapes rather than inspecting the size prop. Test both
    // directions of a CSS-only resize on an already mounted image glyph.
    const painted = await evaluate(`(()=>{
      const icon = document.querySelector('#gallery [data-sample="ImagePlus"][data-size="18"]')
      const visible = () => [...icon.querySelectorAll('path,rect,circle')].filter(el=>el.getClientRects().length).map(el=>el.outerHTML)
      const full = visible()
      icon.classList.add('size-4')
      const small = visible()
      icon.removeAttribute('class')
      return [full,small,visible()]
    })()`)
    assert.ok(painted[1].length>0 && painted[1].length<painted[0].length,'compact artwork omits the small sun')
    assert.deepEqual(painted[2],painted[0],'restoring the canvas restores the standard artwork')
  }
  if (uiFamily === 'dsh') {
    assert.equal(await evaluate('getComputedStyle(document.querySelector("#props-icon path")).strokeWidth'), '3px',
      'absolute width applies once to the native non-scaling stroke')
    const weights = await evaluate(`[16,18,20].map(size => ['Search','Folder','ZoomIn','FilePlus2','Send'].map(name => {
      const svg = document.querySelector('#gallery [data-sample="'+name+'"][data-size="'+size+'"]')
      const node = [...svg.querySelectorAll('path')].find(path => getComputedStyle(path).stroke !== 'none')
      const { strokeWidth, vectorEffect } = getComputedStyle(node)
      return parseFloat(strokeWidth) * (vectorEffect === 'non-scaling-stroke' ? 1 : node.getScreenCTM().a)
    }))`)
    for (const row of weights) assert.deepEqual(row, [1,1,1,1,1.3], 'DSH native and extended strokes retain their optical weight across sizes')
  }
  const remix = uiFamily === 'remix'
  assert.equal(await evaluate('document.querySelector("#props-icon").getAttribute("stroke-width")'),remix?null:'1.5','the configured family applies compatible stroke props')
  assert.equal(await evaluate('document.querySelector("#props-icon").getAttribute("fill")'),remix?'currentColor':'none','the configured family has its native fill')
  const fileGallery=()=>evaluate(`Promise.all(Array.from(document.querySelectorAll('#file-types img')).map(async image=>{await image.decode();return {src:image.getAttribute('src'),width:image.naturalWidth,height:image.naturalHeight,family:image.dataset.fileIconFamily,hidden:image.getAttribute('aria-hidden'),alt:image.alt,variant:image.dataset.fileIconKind,side:image.getBoundingClientRect().width}}))`)
  const linkIcons = selector => evaluate(`Promise.all(Array.from(document.querySelectorAll(${JSON.stringify(selector)}), async image => {
    await image.decode();
    return [image.dataset.fileIcon, image.dataset.fileIconFamily, image.getAttribute('src')];
  }))`)
  assert.deepEqual(await evaluate(`${JSON.stringify(samplePaths)}.map(path=>window.fileIconName(path))`),expectedFileNames,'file rows resolve names, compound extensions, Windows paths and unknown files')
  if (filePack === 'dsh') {
    const cases = [...Object.entries(dshMap.names), ...Object.entries(dshMap.extensions).map(([ext, icon]) => ['sample.' + ext, icon])]
    const resolved = await evaluate(`${JSON.stringify(cases.map(([path]) => path))}.map(path=>window.fileIconName(path))`)
    assert.deepEqual(resolved, cases.map(([, icon]) => icon), 'all DSH names and suffixes resolve through the renderer')
    assert.deepEqual(await evaluate(`['name: demo', 'dependencies: { flutter: sdk }'].map(text =>
      window.fileIconName('lib/main.dart', { files: { 'config/pubspec.yaml': text } }))`), ['dart', 'flutter'])
  }
  if (usesPithMap) {
    const cases = [...Object.entries(pithMap.names), ...Object.entries(pithMap.extensions).map(([ext, icon]) => ['sample.' + ext, icon])]
    const resolved = await evaluate(`${JSON.stringify(cases.map(([path]) => path))}.map(path=>window.fileIconName(path))`)
    assert.deepEqual(resolved, cases.map(([, icon]) => icon), 'all Pith names and suffixes resolve through the renderer')
  }
  if (usesSplitPacks) {
    // Check the inset and the visible weight of the smallest details.
    const paths = ['index.ts', 'report.pdf', 'photo.png', 'writing.odt', 'unknown.custom']
    const { heights: [materialHeight, ...untitledHeights], paperArea, letterPixels } = await evaluate(`(async () => {
      const images = new Map([...document.querySelectorAll('#file-types [data-file-icon-kind="tree"]')]
        .map(image => [image.dataset.fileIcon, image]));
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      async function rasterize(path, side) {
        const image = images.get(path);
        await image.decode();
        canvas.width = canvas.height = side;
        context.drawImage(image, 0, 0, side, side);
        return context.getImageData(0, 0, side, side).data;
      }
      const heights = [];
      for (const path of ${JSON.stringify(paths)}) {
        const side = 48; // Three samples per CSS pixel in a 16px cell.
        const pixels = await rasterize(path, side);
        let top = side;
        let bottom = -1;
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i] < 96) continue;
          const y = Math.floor(i / (4 * side));
          top = Math.min(top, y);
          bottom = y;
        }
        heights.push((bottom - top + 1) / 3);
      }
      const paper = await rasterize('unknown.custom', 16);
      let paperArea = 0;
      for (let i = 3; i < paper.length; i += 4) paperArea += paper[i] / 255;

      const badge = await rasterize('report.pdf', 36); // An 18px card on a 2x display.
      let letterPixels = 0;
      for (let i = 0; i < badge.length; i += 4) {
        if (badge[i + 3] > 200 && Math.min(badge[i], badge[i + 1], badge[i + 2]) > 195) letterPixels++;
      }
      return { heights, paperArea, letterPixels };
    })()`)
    for (const [index, height] of untitledHeights.entries()) {
      assert(Math.abs(height - materialHeight) <= 1.25,
        `${paths[index + 1]} paints ${height}px inside its cell, compared with ${materialHeight}px for index.ts`)
    }
    assert(paperArea >= 32, `generic paper outline covers ${paperArea.toFixed(1)} equivalent pixels in a 16px cell`)
    assert(letterPixels >= 34, `PDF lettering retains ${letterPixels} light pixels in an 18px card at 2x`)
  }
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-attachment-card] [data-file-icon],[data-presented-files] [data-file-icon]')).map(image=>image.getBoundingClientRect().width)`),[18,18],'real attachment/presented file cards use 18px artwork')
  assert.equal(await evaluate(`Promise.all(Array.from(document.querySelectorAll('#app-brands img')).map(async image=>{await image.decode();return image.naturalWidth>0})).then(results=>results.every(Boolean))`),true,'custom Pi/Pith SVG decodes')
  await evaluate(`document.querySelector('#summary-file-links button[aria-expanded]').click()`)
  await waitFor(`document.querySelectorAll('#summary-file-links [data-file-link]').length === ${summaryFiles.length}`)
  await evaluate(`document.querySelector('#file-links a').click()`)
  assert.deepEqual(await evaluate('window.openedIconLink'),{path:'/fixture/report.pdf',line:2},'an icon-prefixed Markdown link retains its file target and line')
  await evaluate(`document.querySelector('#summary-file-links [data-file-link]').click()`)
  assert.deepEqual(await evaluate('window.openedIconLink'),{path:'/fixture/proposal.docx'},'an icon-prefixed summary link opens the same file')
  for(const size of [16,18,20])assert.equal(await evaluate(`Array.from(document.querySelectorAll('#gallery svg[data-size="${size}"]')).every(svg=>svg.getBoundingClientRect().width===${size}&&svg.getBoundingClientRect().height===${size})`),true,''+size+'px gallery retains the actual canvas size')
  assert.equal(await evaluate('window.iconRef.current===document.querySelector("#props-icon")'),true,'SVG ref follows the active artwork')
  const successMark = await evaluate(`(() => {
    const animated = document.querySelector('input[aria-label="Success example"]').parentElement.querySelector('svg');
    const plain = document.querySelector('#gallery [data-sample="Check"][data-size="18"]');
    const paths = svg => [...svg.querySelectorAll('path')].map(path=>path.getAttribute('d'));
    return [animated.dataset.iconFamily, paths(animated), paths(plain)];
  })()`)
  assert.equal(successMark[0],uiFamily,'animated marks use the active family')
  assert.deepEqual(successMark[1],successMark[2],'the animated check draws the shared glyph')
  const files=await fileGallery()
  assert(files.every(icon=>icon.hidden==='true'&&icon.alt===''),'file icons stay decorative')
  assert(files.every(icon=>icon.width>0&&icon.height>0&&icon.side===(icon.variant==='card'?18:16)),'tree/tab/card artwork decodes at the shared sizes')
  const expected = samplePaths.flatMap(path=>Array(3).fill(expectedArtwork(path)))
  assert.deepEqual(files.map(({ family, src })=>({ family,src })),expected,'filenames and extensions load the expected assets')
  const expectedLinkIcons = paths => paths.map(path => {
    const { family,src } = expectedArtwork(path)
    return ['/fixture/'+path,family,src]
  })
  assert.deepEqual(await linkIcons('#file-links a [data-markdown-link-icon] img'),expectedLinkIcons(additionSamples),'Markdown prefixes decode the same file icons as the tree')
  assert.deepEqual(await linkIcons('#summary-file-links [data-file-link] img'),expectedLinkIcons(summaryFiles),'summary links decode the same file icons as the tree')
  const cardIcons = '[data-attachment-card] [data-file-icon],[data-presented-files] [data-file-icon]'
  assert.deepEqual(await linkIcons(cardIcons),expectedLinkIcons(['report.pdf','recording.mp3']),'attachment/presented cards decode the same file icons as the tree')
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(cardIcons)})).map(image=>image.getBoundingClientRect().width)`),[18,18],'real attachment/presented cards preserve the card size')
  assert.equal(await evaluate(`(()=>{const svg=document.querySelector('#primary-actions [data-app-icon="Stop"]');const path=svg.querySelector('path');return getComputedStyle(path).fill===getComputedStyle(svg.closest('button')).color||getComputedStyle(path).stroke===getComputedStyle(svg.closest('button')).color})()`),true,'stop artwork retains the action colour')
  const drawings = new Map(rendered.map(icon=>[icon.name,icon.drawing]))
  assert.equal(drawings.get('BookOpenText'), drawings.get('FileText'), 'documentation uses the text file drawing')
  if (uiFamily === 'dsh') {
    assert.notEqual(drawings.get('Stop'), drawings.get('Ban'), 'stop differs from the cancelled state')
    assert.notEqual(drawings.get('FullAccess'), drawings.get('AlertTriangle'), 'unconfined mode uses a dedicated permission glyph')
  }
  if (uiFamily === 'pith' || uiFamily === 'dsh') {
    assert.notEqual(drawings.get('Discuss'), drawings.get('Chats'), 'chat rooms and ordinary conversations use distinct glyphs')
  }
  if (uiFamily === 'pith' && (cut === 'contour' || cut === 'contour-ink')) {
    assert.equal(drawings.get('RestoreFilesAndConversation'), drawings.get('Rewind'), 'combined restore shares the rewind arrow')
  }
  if (uiFamily === 'pith' && (cut === 'minimal' || cut === 'facet')) {
    const restore = ['RestoreFiles','RestoreConversation','RestoreFilesAndConversation','Rewind']
    assert.equal(new Set(restore.map(name=>drawings.get(name))).size,restore.length,uiPackNames.pith+' distinguishes every restore scope from rewind')
  }
  for(const names of [
    ['BookOpen','BookOpenCheck','BookOpenText'], ['Copy','CopyMarkdown','FileCode2'],
    ['Pin','PinOff'], ['Archive','ArchiveRestore'], ['Folder','FolderOpen'], ['MessageIncoming','MessageOutgoing'],
    ['RestoreFiles','RestoreConversation','Rewind'], ['DiffSideBySide','DiffStacked']
  ]){
    assert.equal(new Set(names.map(name=>drawings.get(name))).size,names.length,names.join('/')+': each related action has a distinct drawing')
  }
  const actions = await evaluate(`['Send prompt', 'Queue message', 'Stop generating'].map(label => {
    const button = document.querySelector('#primary-actions button[aria-label="' + label + '"]')
    const svg = button.querySelector('svg')
    const { width, height } = button.getBoundingClientRect()
    const style = getComputedStyle(button)
    return { icon: svg.dataset.appIcon, width: svg.getBoundingClientRect().width,
      circular: width === height && width > 0 && style.cornerShape === 'superellipse(1)' && parseFloat(style.borderRadius) >= width / 2,
      colors: [getComputedStyle(svg).color, style.backgroundColor] }
  })`)
  const up = uiFamily === 'dsh' ? 'Send' : 'ArrowUp'
  assert.ok(actions.every(action => action.circular), 'send, queue and stop have circular backgrounds')
  assert.deepEqual(actions.map(({ icon, width }) => [icon, width]), [[up, 20], [up, 20], ['Stop', 20]],
    'send and queue use the family up arrow and stop retains its own 20px glyph')
  const [sendColors, , stopColors] = actions.map(action => action.colors)
  assert.deepEqual(stopColors, sendColors, 'stop and send share the same icon and button colours')
  await evaluate(`document.querySelectorAll('#primary-actions button[type="submit"]').forEach(button => button.click())`)
  assert.deepEqual(await evaluate('[window.sent, window.queued]'), ['Send example', 'Queue example'])
  await evaluate(`document.querySelector('#primary-actions [data-app-icon="Stop"]').closest('button').click()`)
  assert.equal(await evaluate('window.stopPressed'),true,'the migrated stop control still acts')
  const legends = selector => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector + ' kbd')}), key => key.textContent.trim())`)
  for (const selector of ['#keycaps', '#compact-keycaps']) {
    assert.deepEqual(await legends(selector), ['⌃', '⌥', '⇧', '⌘', '⌫'], 'both Mac displays use the same Unicode symbols')
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector + ' [role=group]')}).getAttribute('aria-label')`),
      'Control+Alt+Shift+Meta+Backspace', 'the whole chord retains its accessible label')
  }
  assert.equal(await evaluate(`document.querySelector('#compact-keycaps [role=group]').textContent.trim()`), '⌃⌥⇧⌘⌫', 'the compact Mac display groups the chord')
  assert.deepEqual(await legends('#portable-keycaps'), ['Ctrl', 'Alt', 'Shift', ''], 'Windows and Linux use portable modifier names')
  assert.equal(await evaluate(`document.querySelector('#portable-keycaps kbd:last-child svg')?.dataset.iconFamily`), 'lucide-keycap', 'the portable Backspace keeps its keyboard artwork')
  console.log('PASS: all '+expectedNames.length+' UI/keyboard glyphs, 16/18/20px galleries, primary actions, individual keycaps, CSS sizing, refs and accessibility')

  await evaluate('document.querySelector("#checkbox button").click()')
  await pause(remix?30:80)
  const appearance = remix ? 'getComputedStyle(document.querySelector("#checkbox svg")).opacity' : 'document.querySelector("#checkbox svg path").getAttribute("stroke-dasharray")'
  const during=await evaluate(appearance)
  await pause(400)
  assert.equal(await evaluate('document.querySelector("#checkbox button").getAttribute("aria-checked")'),'true','checkbox input works')
  const settled=await evaluate(appearance)
  assert.notEqual(settled,during,'the shared mark animates into view')
  assert.equal(await evaluate('document.querySelector("#checkbox svg").dataset.iconFamily'),uiFamily,'checkbox uses the active artwork')
  assert.ok((await evaluate('document.querySelector("#checkbox svg path").getAttribute("d")')).length>0,'checkbox keeps real geometry')
  await evaluate('window.controls.setMixed(true)');await pause(400)
  assert.equal(await evaluate('document.querySelector("#checkbox button").getAttribute("aria-checked")'),'mixed','mixed state works')
  assert.equal(await evaluate('document.querySelector("#checkbox svg").dataset.appIcon'),'minus','mixed state uses the shared minus')
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await evaluate('window.fixtureReady=false')
  await navigate('Page.reload')
  ready=false
  for(let i=0;i<240&&!ready;i++){ready=await evaluate('!!window.fixtureReady');if(!ready)await pause(50)}
  assert(ready,'Reduced motion fixture mounted')
  await evaluate('document.querySelector("#checkbox button").click()');await pause(80)
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#checkbox svg")).opacity'),'1','Reduced motion settles immediately')
  console.log('PASS: checkbox input, mixed state, shared glyph drawing and reduced motion')

  const loaded=await evaluate(`Promise.all(Array.from(document.querySelectorAll('[data-provider-icon]')).map(async element=>{const source=getComputedStyle(element).maskImage.slice(5,-2);const image=new Image();image.src=source;await image.decode();return {id:element.dataset.providerIcon,width:image.naturalWidth,height:image.naturalHeight}}))`)
  assert.equal(loaded.length,providers.length)
  assert(loaded.every(image=>image.width>0&&image.height>0),'All bundled provider masks decode')
  const nativeDark = `matchMedia('(prefers-color-scheme: dark)').matches`
  const setNativeTheme = async theme => {
    await new Promise((resolve,reject)=>child.stdin.write(theme+'\n',error=>error?reject(error):resolve()))
    await waitFor(`${nativeDark} === ${theme==='dark'}`)
  }
  const resolvedTheme = theme => `document.documentElement.classList.contains('${theme}') && getComputedStyle(document.documentElement).colorScheme === '${theme}'`
  const setFixtureTheme = async (theme, resolved = theme) => {
    await evaluate(`window.setFixtureTheme('${theme}')`)
    await waitFor(`window.fixtureTheme === '${theme}' && ${resolvedTheme(resolved)}`)
  }
  const assertFileColors = async theme => {
    const samples = compositedColors.map(([path, light, dark]) => [path, (theme==='light'?light:dark).map(hex=>rgb(hex).split(',').map(Number))])
    // Sample composited <img> pixels, not a detached SVG or a drawImage of the
    // source: the paint must see the embedding element's used color scheme.
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))')
    const boxes = await evaluate(`Promise.all(${JSON.stringify(samples.map(([path])=>path))}.map(async path=>{
      const image=[...document.querySelectorAll('#file-types [data-file-icon-kind="tree"]')].find(image=>image.dataset.fileIcon===path);
      await image.decode();
      const {left,top,right,bottom}=image.getBoundingClientRect();
      return {left:left+scrollX,top:top+scrollY,right:right+scrollX,bottom:bottom+scrollY};
    }))`)
    const x=Math.floor(Math.min(...boxes.map(box=>box.left))),y=Math.floor(Math.min(...boxes.map(box=>box.top)))
    const width=Math.ceil(Math.max(...boxes.map(box=>box.right)))-x,height=Math.ceil(Math.max(...boxes.map(box=>box.bottom)))-y
    const {data} = await send('Page.captureScreenshot',{captureBeyondViewport:true,clip:{x,y,width,height,scale:3}})
    const hits = await evaluate(`(async()=>{
      const image=new Image();image.src='data:image/png;base64,${data}';await image.decode();
      const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
      const context=canvas.getContext('2d');context.drawImage(image,0,0);
      const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
      const sx=canvas.width/${width},sy=canvas.height/${height};
      const expected=${JSON.stringify(samples.map(([, colors])=>colors))};
      return ${JSON.stringify(boxes)}.map((box,index)=>{
        const colors=expected[index];
        const counts=colors.map(()=>0);
        for(let y=Math.ceil((box.top-${y})*sy);y<Math.floor((box.bottom-${y})*sy);y++){
          for(let x=Math.ceil((box.left-${x})*sx);x<Math.floor((box.right-${x})*sx);x++){
            const p=(y*canvas.width+x)*4;
            // Leave a little margin for antialiasing of the native 1px strokes.
            colors.forEach((color,i)=>{if(color.every((channel,j)=>Math.abs(channel-pixels[p+j])<=8))counts[i]++});
          }
        }
        return counts;
      });
    })()`)
    for(const [index,[path,colors]] of samples.entries()){
      assert(hits[index].every(count=>count>=2),theme+': '+path+' paints the expected colors '+JSON.stringify(colors)+'; matching pixels '+hits[index])
    }
  }
  const themedImages = `Array.from(document.querySelectorAll('img[data-file-icon]'))`
  if(compositedColors) await evaluate(`window.themedFileIcons=${themedImages}.map(image=>[image,image.getAttribute('src')]);void 0`)
  const assertStableThemedImages = async () => {
    assert.equal(await evaluate(`(()=>{
      const current=${themedImages};
      return current.length===window.themedFileIcons.length && window.themedFileIcons.every(([image,src],index)=>image===current[index]&&src===image.getAttribute('src'));
    })()`),true,'theme changes preserve file icon nodes and their exact URLs')
  }
    for(const theme of ['light','dark']){
    if(compositedColors) await setNativeTheme(theme==='light'?'dark':'light')
    await setFixtureTheme(theme)
    await pause(200)
    if(compositedColors){
      assert.equal(await evaluate(nativeDark),theme==='light','explicit renderer theme is opposite the system preference')
      await assertFileColors(theme)
      await assertStableThemedImages()
    }else{
      const sampledColors=await evaluate(`Promise.all(${JSON.stringify(themeColorSamples.map(([path])=>path))}.map(async path=>{const image=Array.from(document.querySelectorAll('#file-types [data-file-icon-kind="tree"]')).find(image=>image.dataset.fileIcon===path);await image.decode();const canvas=document.createElement('canvas');canvas.width=48;canvas.height=48;const context=canvas.getContext('2d');context.drawImage(image,0,0,48,48);const data=context.getImageData(0,0,48,48).data;const colors=new Set();for(let i=0;i<data.length;i+=4)if(data[i+3]===255)colors.add([data[i],data[i+1],data[i+2]].join(','));return [path,[...colors]]}))`)
      const pixelsByPath=new Map(sampledColors)
      for(const [path,light,dark] of themeColorSamples)assert(pixelsByPath.get(path).includes(theme==='light'?light:dark),theme+': '+path+' uses the palette for '+filePack)
    }
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-provider-icon]')).backgroundColor===getComputedStyle(document.querySelector('[data-provider-icon]')).color`),true,'Brand inherits theme color')
    if(process.env.PI_ICONS_SCREENSHOT_DIR){
      await mkdir(process.env.PI_ICONS_SCREENSHOT_DIR,{recursive:true})
      const {cssContentSize}=await send('Page.getLayoutMetrics')
      const screenshot=await send('Page.captureScreenshot',{captureBeyondViewport:true,clip:{x:0,y:0,width:cssContentSize.width,height:cssContentSize.height,scale:1}})
      await writeFile(join(process.env.PI_ICONS_SCREENSHOT_DIR,theme+'.png'),Buffer.from(screenshot.data,'base64'))
      const fileClip=await evaluate(`(()=>{const gallery=document.querySelector('#file-types'),title=gallery.previousElementSibling,cards=gallery.nextElementSibling;const top=title.getBoundingClientRect().top+scrollY,bottom=cards.getBoundingClientRect().bottom+scrollY;return {x:0,y:top-8,width:innerWidth,height:bottom-top+16,scale:1}})()`)
      await writeFile(join(process.env.PI_ICONS_SCREENSHOT_DIR,theme+'-file-types.png'),Buffer.from((await send('Page.captureScreenshot',{captureBeyondViewport:true,clip:fileClip})).data,'base64'))
      const additionsClip=await evaluate(`(()=>{const gallery=document.querySelector('#file-additions'),title=gallery.previousElementSibling;const top=title.getBoundingClientRect().top+scrollY,bottom=gallery.getBoundingClientRect().bottom+scrollY;return {x:0,y:top-8,width:innerWidth,height:bottom-top+16,scale:2}})()`)
      await writeFile(join(process.env.PI_ICONS_SCREENSHOT_DIR,theme+'-file-additions.png'),Buffer.from((await send('Page.captureScreenshot',{captureBeyondViewport:true,clip:additionsClip})).data,'base64'))
      const keycapClip=await evaluate(`(()=>{const bounds=document.querySelector('#keycap-examples [role=group]').getBoundingClientRect();return {x:bounds.left+scrollX-12,y:bounds.top+scrollY-12,width:bounds.width+24,height:bounds.height+24,scale:2}})()`)
      await writeFile(join(process.env.PI_ICONS_SCREENSHOT_DIR,theme+'-keycaps.png'),Buffer.from((await send('Page.captureScreenshot',{captureBeyondViewport:true,clip:keycapClip})).data,'base64'))
      await evaluate('document.querySelector("#brands").scrollIntoView({block:"end"})')
      await writeFile(join(process.env.PI_ICONS_SCREENSHOT_DIR,theme+'-controls.png'),Buffer.from((await send('Page.captureScreenshot')).data,'base64'))
      await evaluate('window.scrollTo(0,0)')
    }
  }
  if(compositedColors){
    // The last explicit dark check left the native preference light. Switching
    // to System must repaint, and changing native preference must repaint again.
    await setFixtureTheme('system','light')
    await assertFileColors('light')
    await assertStableThemedImages()
    for(const theme of ['dark','light']){
      await setNativeTheme(theme)
      await waitFor(`window.fixtureTheme === 'system' && ${resolvedTheme(theme)}`)
      await assertFileColors(theme)
      await assertStableThemedImages()
    }
    console.log('PASS: '+filePackNames[filePack]+' follows explicit light/dark against the opposite native preference and live System changes, without replacing images or URLs')
  }
  assert.deepEqual(exceptions,[],'No renderer exceptions')
  console.log('PASS: '+loaded.length+' provider aliases, SVG asset decoding, light/dark themes')

  const buttonShape = 'getComputedStyle(document.querySelector("#props-button")).cornerShape'
  const cornerRadios = label => `document.querySelectorAll('#appearance [role="radiogroup"][aria-label="${label}"] [role="radio"]')`
  const radios = cornerRadios('Corner style')
  assert.equal(await evaluate(buttonShape),'superellipse(1.5)','fresh profile defaults to superellipse(1.5)')
  await evaluate('window.controls.setAppearance(true)')
  for(const [locale,group,squircle,round] of [['zh-CN','圆角风格','超椭圆','普通圆角'],['zh-TW','圓角樣式','超橢圓','一般圓角'],['en','Corner style','Squircle','Rounded']]){
    await evaluate(`window.setLocale(${JSON.stringify(locale)})`)
    await waitFor(`${cornerRadios(group)}.length === 2`)
    const choices = await evaluate(`Array.from(${cornerRadios(group)}, radio=>[radio.closest('label').textContent.trim(),radio.ariaChecked])`)
    assert.deepEqual(choices,[[squircle,'true'],[round,'false']],locale+': localized corner choices and default')
  }
  await evaluate(`${radios}[1].click()`)
  await waitFor(`${radios}[1].ariaChecked === 'true' && ${buttonShape} === 'superellipse(1)'`)
  await evaluate('window.fixtureReady=false')
  await navigate('Page.reload')
  await waitFor('window.fixtureReady')
  assert.equal(await evaluate(buttonShape),'superellipse(1)','rounded corners persist before Appearance opens')
  await evaluate('window.controls.setAppearance(true)')
  await waitFor(`${radios}[1]?.ariaChecked === 'true'`)
  await evaluate(`${radios}[0].click()`)
  await waitFor(`${radios}[0].ariaChecked === 'true' && ${buttonShape} === 'superellipse(1.5)'`)
  // A same-origin window changes the preference while this settings panel stays open.
  for (const [value,index,shape] of [['round',1,'superellipse(1)'],['unknown',0,'superellipse(1.5)']]) {
    await evaluate(`(() => {
      const peer = document.createElement('iframe')
      peer.hidden = true
      document.body.append(peer)
      peer.contentWindow.localStorage.setItem('pi-app:corner-style', ${JSON.stringify(value)})
      peer.remove()
    })()`)
    await waitFor(`${radios}[${index}].ariaChecked === 'true' && ${buttonShape} === '${shape}'`)
  }
  await evaluate('localStorage.removeItem("pi-app:corner-style")')
  // A stale preference from an older installation cannot alter the first render.
  for(const oldStyle of ['square','rounded']){
    await evaluate(`localStorage.setItem("pi-app:ui-style",${JSON.stringify(oldStyle)});window.fixtureReady=false`)
    await navigate('Page.reload')
    await waitFor('window.fixtureReady')
    assert.deepEqual(await evaluate('(()=>{const s=getComputedStyle(document.querySelector("#props-button"));return [s.cornerShape,s.borderTopLeftRadius]})()'),['superellipse(1.5)','12px'],oldStyle+' preference is ignored')
    assertGallery(await gallery())
    assert.deepEqual(await fileGallery(),files,'cold renderer keeps the same file artwork')
  }
  assert.deepEqual(exceptions,[],'Settings and cold renderer initialization have no exceptions')
  console.log('PASS: localized corner choices switch live, persist across reload and ignore obsolete settings')

  // Load the production assets from a local HTML file just as the packaged
  // renderer does. Every reachable file drawing must decode via relative URLs;
  // licenses must travel with the build, not just exist in the source checkout.
  assert.equal(await readFile(join(repo,'out/renderer/licenses/remix-icons.txt'),'utf8'),await readFile(join(repo,'src/renderer/public/licenses/remix-icons.txt'),'utf8'),'production includes the Remix license')
  for(const license of ['tabler-icons','lucide','hugeicons','deepseek-harness']){
    assert.deepEqual(await readFile(join(repo,'out/renderer/licenses',license+'.txt')),await readFile(join(repo,'src/renderer/public/licenses',license+'.txt')),license+': license ships with production')
  }
  assert.equal(await readFile(join(repo,'out/renderer/licenses/phosphor-icons.txt'),'utf8'),await readFile(join(repo,'src/renderer/public/licenses/phosphor-icons.txt'),'utf8'),'production includes the license for the vendored pin artwork')
  const productionIcons=join(repo,'out/renderer/file-icons')
  const fileLicenses = [
    ['dsh', join(repo,'src/renderer/public/licenses/deepseek-harness.txt')],
    ['untitled-ui', join(repo,'src/renderer/public/licenses/untitled-ui-file-icons.txt')],
    ['material-file-icons', join(repo,'node_modules/material-file-icons/LICENSE')]
  ]
  for(const [family, license] of fileLicenses){
    assert.deepEqual(await readFile(join(productionIcons,family,'LICENSE.txt')),await readFile(license),family+': production retains the license')
  }
  const bundledFamilies = await readdir(productionIcons)
  for (const retired of ['catppuccin','flaticon']) assert(!bundledFamilies.includes(retired),retired+': retired file pack is absent')
  for(const notice of ['LICENSE.txt','NOTICE.txt']){
    assert.deepEqual(await readFile(join(productionIcons,'tabler',notice)),await readFile(join(repo,'resources/tabler-file-icons',notice)),notice+': production retains the Tabler license and notice')
  }
  if(filePack==='tabler'){
    const officeAndMedia = await Promise.all(additionSamples.map(path=>readFile(join(productionIcons,'tabler',expectedFileIcon.get(path)+'.svg'),'utf8')))
    const drawings = officeAndMedia.map(svg=>svg.match(/<(?:path|rect|circle|line|polyline|polygon|ellipse)\b[^>]*>/g)?.join(''))
    assert(drawings.every(Boolean) && new Set(drawings).size===additionSamples.length,'PDF, word processing, spreadsheets, slides, audio and video each have distinct geometry')
  }
  for(const notice of ['LICENSE.txt','LUCIDE-LICENSE.txt','NOTICE.txt']){
    assert.deepEqual(await readFile(join(productionIcons,'unfancy-lucide',notice)),await readFile(join(repo,'resources/unfancy-file-icons',notice)),notice+': production retains the Unfancy Lucide notice')
  }
  for(const notice of ['LICENSE.txt','NOTICE.txt'])assert.equal(await readFile(join(productionIcons,notice),'utf8'),await readFile(join(repo,'resources/bearded-icons',notice),'utf8'),notice+': production retains upstream notice')
  for(const notice of ['LICENSE.txt','NOTICE.txt'])assert.equal(await readFile(join(productionIcons,'pierre',notice),'utf8'),await readFile(join(repo,'resources/pierre-icons',notice),'utf8'),notice+': production retains the Pierre notice')
  assert.equal(await readFile(join(productionIcons,'pierre/EXTENSIONS-NOTICE.txt'),'utf8'),await readFile(join(repo,'resources/pierre-icons-extensions/NOTICE.txt'),'utf8'),'production retains attribution for the app additions')
  const productionKeycaps=join(repo,'out/renderer/lucide-keycaps')
  for(const name of await readdir(join(repo,'src/renderer/public/lucide-keycaps'))){
    assert.deepEqual(await readFile(join(productionKeycaps,name)),await readFile(join(repo,'src/renderer/public/lucide-keycaps',name)),name+': production retains the keyboard SVGs and licenses')
  }
  await cp(productionIcons,join(temporary,'file-icons'),{recursive:true})
  const localFixture=join(temporary,'file-icons.html')
  await writeFile(localFixture,'<!doctype html><html><body></body></html>')
  await send('Network.enable')
  await send('Network.setBlockedURLs',{urls:['http://*','https://*']})
  await navigate('Page.navigate',{url:pathToFileURL(localFixture).href})
  const pithPacks = ['pith', 'minimal', 'minimal-contour', 'minimal-dsh']
  const allArtwork=[
    ...fileArtwork,...pithArtwork.flatMap(name=>pithPacks.map(pack=>pack+'/'+name)),...untitledArtwork.map(name=>'untitled-ui/'+name),...materialArtwork.map(name=>'material-file-icons/'+name),
    ...dshArtwork.map(name=>'dsh/'+name),
    ...tablerArtwork.map(name=>'tabler/'+name),
    ...unfancyCategories.map(name=>'unfancy-lucide/'+name),...pierreArtwork.map(name=>'pierre/'+name)
  ].map(name=>name+'.svg')
  const decoded=await evaluate(`Promise.all(${JSON.stringify(allArtwork)}.map(async name=>{
    const image=new Image();image.src='./file-icons/'+name;
    try{await image.decode();return new URL(image.src).protocol==='file:'&&image.naturalWidth>0&&image.naturalHeight>0?null:name}catch{return name}
  }))`)
  assert.equal(decoded.length,allArtwork.length)
  assert.deepEqual(decoded.filter(Boolean),[],'every bundled file icon decodes from file://')
  // Compare actual small-size paint. The lighter cut must keep visible ink,
  // and brand marks must survive the production build without restyling.
  const paint = await evaluate(`(async () => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const names = ${JSON.stringify(pithArtwork)}
    const images = await Promise.all(names.map(async name => {
      const variants = await Promise.all(${JSON.stringify(pithPacks)}.map(async family => {
        const image = new Image()
        image.src = './file-icons/' + family + '/' + name + '.svg'
        await image.decode()
        return image
      }))
      return [name, variants]
    }))
    return [16,18].map(size => {
      canvas.width = canvas.height = size
      return images.map(([name, variants]) => {
        const [soft, minimal, contour, dsh] = variants.map(image => {
          ctx.clearRect(0,0,size,size)
          ctx.drawImage(image,0,0,size,size)
          return ctx.getImageData(0,0,size,size).data
        })
        const area = pixels => pixels.reduce((sum, v, i) => i % 4 === 3 ? sum + v / 255 : sum, 0)
        // A flat band without the white monogram loses its format at small sizes.
        let letterPixels = 0
        for (let i = 0; i < minimal.length; i += 4) {
          if (minimal[i + 3] > 200 && Math.min(minimal[i], minimal[i + 1], minimal[i + 2]) > 195) letterPixels++
        }
        // Sum alpha across the left edge so subpixel alignment doesn't change
        // the measured weight. A break in the outline leaves a row without ink.
        const edge = pixels => {
          // The AGENTS.md robot's straight side starts below its rounded forehead.
          const top = name === 'agents' ? .5 : .4
          let ink = Infinity
          for (let y = Math.floor(size * top); y < size * .6; y++) {
            let width = 0
            for (let x = 0; x < size / 4; x++) width += pixels[(y * size + x) * 4 + 3] / 255
            ink = Math.min(ink, width)
          }
          return ink * 24 / size
        }
        // Sample isolated vertical strokes, including the scaled Y in YAML.
        const stem = { md: [2.55, 10], mp3: [8, 8], yaml: [5.8, 11], lib: [2.34, 8] }[name]
        let softWeight = null
        if (stem) {
          const [cx, cy] = stem.map(n => n * size / 16)
          const row = Math.floor(cy) * size
          let ink = 0
          for (let x = Math.floor(cx - 1); x < Math.ceil(cx + 1); x++) ink += soft[4 * (row + x) + 3] / 255
          softWeight = ink * 24 / size
        }
        return [name, area(soft), area(minimal), soft.every((v, i) => v === minimal[i] && v === contour[i] && v === dsh[i]),
          letterPixels, edge(minimal), area(dsh), edge(dsh), area(contour), edge(contour), softWeight]
      })
    })
  })()`)
  if (uiFamily === 'pith' && cut === 'facet') {
    if (!process.env.VITE_PITH_FILE_ICON_FAMILY) assert.equal(filePack, 'minimal-dsh')
    for (const name of ['FileText', 'Folder', 'Search', 'PanelLeftOpen']) {
      const weight = Number(rendered.find(icon => icon.name === name).weight)
      assert.equal(weight * 16 / 24, 1, name + ': Facet outline matches light Minimal at 16px')
    }
  }
  // Copy uses Contour's base stroke, without the optical adjustments of dense glyphs.
  const contourWeight = cut === 'contour' ? Number(rendered.find(icon => icon.name === 'Copy').weight) : 1.75
  if (cut === 'contour' && !process.env.VITE_PITH_FILE_ICON_FAMILY) assert.equal(filePack, 'pith')
  for (const rows of paint) {
    for (const [name, soft, minimal, identical, letterPixels, edge, dsh, dshEdge, contour, contourEdge, softWeight] of rows) {
      assert(soft > 8, name + ': Soft Geometry paints at compact size')
      if (softWeight !== null) {
        assert(Math.abs(softWeight - contourWeight) < .15, name + ': Soft Geometry matches Contour, measured ' + softWeight)
      }
      assert(contour > 8, name + ': Contour Minimal paints at compact size')
      assert(dsh > 8, name + ': DSH Minimal paints at compact size')
      assert(minimal > 8, name + ': Minimal paints at compact size')
      if (['file', 'txt', 'png', 'jpg', 'mov', 'agents', 'node', 'pkg', 'zip', 'tar'].includes(name)) {
        assert(Math.abs(contourEdge - contourWeight) < .15, name + ': edge matches Contour UI stroke, measured ' + contourEdge)
        assert(Math.abs(dshEdge - 1.5) < .15, name + ': light Minimal edge matches a 1px UI stroke at 16px, measured ' + dshEdge)
        assert(Math.abs(edge - 2) < .15, name + ': continuous standard Minimal edge, measured ' + edge)
      }
      if (['py', 'go', 'tsx', 'docker'].includes(name)) {
        assert(identical, name + ': retains the original logo')
      }
      if (['doc', 'xls', 'ppt', 'rtf'].includes(name)) {
        assert(!identical && letterPixels >= 4, name + ': Minimal page keeps a legible white letter')
      }
      if (['file', 'ts', 'zip', 'png', 'ipynb'].includes(name)) {
        assert(minimal < soft, name + ': Minimal has a lighter silhouette')
      }
    }
  }
  console.log('PASS: '+pithArtwork.length+' Pith drawings per family, '+untitledArtwork.length+' Untitled UI, '+materialArtwork.length+' Material and all retained SVGs decode from file://; file links, associations and colors match the configured packs')
} finally {
  ws?.close()
  if(child && child.exitCode === null && child.signalCode === null) await new Promise(resolve=>{
    child.once('exit',resolve);child.kill();setTimeout(resolve,5000).unref()
  })
  await server?.close()
  await rm(temporary,{recursive:true,force:true,maxRetries:5,retryDelay:100})
}
