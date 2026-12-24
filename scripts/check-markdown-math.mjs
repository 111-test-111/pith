/** Real packaged/file:// Markdown math, in isolated Electron; no model calls.
 * PI_MATH_SCREENSHOT_DIR retains light/dark previews. */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { build as bundle } from 'esbuild'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { _electron } from 'playwright-core'
import electron from 'electron'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporary = await mkdtemp(join(repo, 'node_modules/.math-check-'))
let app
try {
  // The app runs Vite's development exports; the packaged renderer does not.
  // Only the former enables micromark's token assertions. Check BOTH with
  // the real shared plugin stack, including every possible streaming prefix.
  const commandFirst = String.raw`行内 \(\frac{\partial u}{\partial t}=\alpha\nabla^2 u\)，求和 \(\sum_{k=1}^{n}k^2\)。`
  const quantumMessage = String.raw`1. **Part 1** distributes the product into the four tensor-operator terms, proves the polarisation identity $\ketbra{x}{y} = \frac14\sum_k \ii^k \proj{x+\ii^k y}$ by expanding and using $\sum_k \ii^k = 0$ and $\sum_k \ii^{2k} = 0$ (the hint), applies it to both cross terms, and boxes the full decomposition in the compact $\frac18\sum_{k,l}\cos((k+l)\pi/2)\,P_k\otimes Q_l$ form.`
  const quantumSources = [
    String.raw`\ketbra{x}{y} = \frac14\sum_k \ii^k \proj{x+\ii^k y}`,
    String.raw`\sum_k \ii^k = 0`, String.raw`\sum_k \ii^{2k} = 0`,
    String.raw`\frac18\sum_{k,l}\cos((k+l)\pi/2)\,P_k\otimes Q_l`
  ]
  const tokenizerCases = [commandFirst, quantumMessage, String.raw`\(\)`, String.raw`\[\]`,
    String.raw`\[\alpha + \frac12\]`, String.raw`$\alpha$`, String.raw`\(\\x\)`,
    String.raw`\(x\q+\frac12\)`, String.raw`\(\]x\)`, String.raw`\[\)x\]`,
    '$5 and $x$ and $10', '$x$5', '$x $', '$\\$10$',
    '> \\[\n> \\frac12\n>\n> +x\n> \\]',
    '> $$\nx\n=\n\\frac12\n$$', '- \\[\n  \\frac12\n\n  +x\n  \\]',
    '`\\(\\frac12\\)`', '```tex\n\\(\\frac12\\)\n```']
  let sessionTexts = []
  if (process.env.PI_MATH_SESSION_PATH) {
    sessionTexts = (await readFile(process.env.PI_MATH_SESSION_PATH, 'utf8')).trim().split('\n')
      .map(line => JSON.parse(line).message).filter(message => message?.role === 'assistant')
      .flatMap(message => (Array.isArray(message.content) ? message.content : []).filter(part => part.type === 'text').map(part => part.text))
  }
  for (const mode of ['development', 'production']) {
    const helper = join(temporary, `parser-${mode}.mjs`)
    await bundle({ stdin: { contents: `
      import {unified} from 'unified'; import remarkParse from 'remark-parse';
      import {REMARK_PLUGINS} from './src/renderer/src/lib/markdown-plugins';
      import {normalizeQuotedMath} from './src/renderer/src/lib/markdown-quoted-math';
      import {splitMarkdownBlocks} from './src/renderer/src/lib/markdown-blocks';
      const p = unified().use(remarkParse).use(REMARK_PLUGINS);
      export const parse = text => { const source = normalizeQuotedMath(text); return p.runSync(p.parse(source), source) };
      export const split = splitMarkdownBlocks;
    `, resolveDir: repo }, outfile: helper, bundle: true, format: 'esm', platform: 'node', conditions: [mode],
      banner: { js: "import {createRequire} from 'node:module'; const require = createRequire(import.meta.url);" } })
    const { parse, split } = await import(pathToFileURL(helper))
    for (const source of [...tokenizerCases, ...sessionTexts]) {
      assert.doesNotThrow(() => parse(source), `${mode}: completed source`)
      for (let i = 0; i <= source.length; i++) {
        const { tail } = split(source.slice(0, i))
        assert.doesNotThrow(() => parse(tail), `${mode}: streaming prefix ${i}`)
      }
    }
    for (const source of [String.raw`\(\frac12\)`, String.raw`\[\frac12\]`, String.raw`$\frac12$`]) {
      const node = parse(source).children[0].children[0]
      assert.equal(node.type, 'inlineMath')
      assert.equal(node.value, String.raw`\frac12`, 'leading command remains intact after delimiter lookahead')
    }
    assert.equal(parse(String.raw`\(\)`).children[0].children[0].value, '', 'empty TeX has no empty data token')
  }
  console.log('PASS: development/production parser assertions, command-first/empty/mismatched TeX and every streaming prefix')

  await writeFile(join(temporary, 'index.html'), `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {Markdown} from '@/lib/markdown';
import {MessageBubble, MessageBubbleContent} from '@/components/agents/message-bubble';
import {StreamingResponse} from '@/components/agents/streaming-response';
import {FileMarkdown} from '@/components/app/FileMarkdown';
import {REMARK_PLUGINS} from '@/lib/markdown-plugins';
import {FileNotebook} from '@/components/app/FileNotebook';
import {ImagePreviewProvider} from '@/components/app/ImagePreview';
import {splitMarkdownBlocks} from '@/lib/markdown-blocks';
import {normalizeQuotedMath} from '@/lib/markdown-quoted-math';
import {I18nProvider,useI18n} from '@/i18n';
import './fixture.css';
window.caughtErrors = [];
const root = createRoot(document.getElementById('root'), {onCaughtError: error => window.caughtErrors.push(error.message)});
REMARK_PLUGINS.push(() => (_tree, file) => {
  if (String(file).includes('<!--math-check-fail-->')) throw new Error('Injected Markdown parser failure');
});
window.faviconLookups = [];
window.pi = {
  openExternal: async()=>{}, openPath: async()=>{},
  browserFaviconPage: async url => {
    if (!url.startsWith('https://favicon-fixture.test/')) return null;
    window.faviconLookups.push(url);
    return {url, html: '<link rel="icon" href="/icon.svg">'};
  },
  browserFaviconImage: async () => 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="green"/></svg>')
};
window.splitMarkdownBlocks = splitMarkdownBlocks;
window.normalizeQuotedMath = normalizeQuotedMath;
function LocaleBridge({children}) { window.setFixtureLocale = useI18n().setLocale; return children; }
const localized = child => React.createElement(I18nProvider,null,React.createElement(LocaleBridge,null,child));
window.renderFixture = (text, streaming = false, width = 640, inReply = false) => {
  const markdown = React.createElement(Markdown,{streaming},text);
  const content = inReply ? React.createElement(MessageBubble,{variant:'ghost',animateIn:false},
    React.createElement(MessageBubbleContent,null,
      React.createElement(StreamingResponse,{status:streaming?'streaming':'complete',showActions:false,announce:false},markdown))) : markdown;
  flushSync(() => root.render(localized(React.createElement('main',{id:'fixture',style:{width,padding:24}},content))));
};
window.renderFileFixture = (text, copies = 1) => flushSync(() => root.render(localized(
  React.createElement('main',{id:'fixture',style:{display:'flex',gap:24}},
    Array.from({length:copies},(_,index)=>React.createElement('div',{key:index,'data-file-markdown':true,style:{width:400,height:520,padding:24,overflow:'auto'}},React.createElement(FileMarkdown,{text})))))));
window.renderNotebook = (text, width = 540) => flushSync(() => root.render(
  React.createElement(I18nProvider,null,React.createElement(ImagePreviewProvider,null,React.createElement('main',{id:'fixture',style:{width,height:850,display:'flex',flexDirection:'column'}},
    React.createElement(FileNotebook,{text,truncated:false,tab:{path:'/fixture/example.ipynb',cwd:'/fixture'},store:{open:()=>{}}}))))));
window.instrumentMath = async () => {
  const {default:temml} = await import('temml');
  const original = temml.renderToString;
  window.mathCalls = 0;
  temml.renderToString = (...args) => { window.mathCalls++; return original(...args) };
};
window.renderFixture('普通 Markdown **加粗**.');
</script></body></html>`)
  await writeFile(join(temporary, 'fixture.css'), `@import ${JSON.stringify(join(repo, 'src/renderer/src/styles.css'))};\n@source ${JSON.stringify(join(repo, 'src/renderer/src'))};`)
  await build({
    configFile: false, root: temporary, base: './', logLevel: 'error',
    resolve: { alias: { '@': join(repo, 'src/renderer/src') } },
    plugins: [react(), tailwindcss()],
    build: { outDir: join(temporary, 'dist'), minify: true }
  })
  const main = join(temporary, 'main.cjs')
  await writeFile(main, `const {app,BrowserWindow}=require('electron');
app.setPath('userData',${JSON.stringify(join(temporary, 'profile'))});
app.whenReady().then(()=>{app.dock?.hide();const w=new BrowserWindow({show:false,width:1100,height:950,webPreferences:{backgroundThrottling:false}});w.loadFile(${JSON.stringify(join(temporary, 'dist/index.html'))});});
app.on('window-all-closed',()=>app.quit());`)
  app = await _electron.launch({ executablePath: electron, args: [main] })
  const page = await app.firstWindow()
  page.setDefaultTimeout(15_000)
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.waitForFunction(() => !!window.renderFixture && document.querySelector('#fixture strong'))
  assert.equal(await page.locator('math').count(), 0)
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => /math-renderer|\.woff2/.test(r.name))), false,
    'plain Markdown does not fetch the formula engine or fonts')
  const render = async (text, streaming = false, width = 640, inReply = false) => {
    await page.evaluate(args => window.renderFixture(...args), [text, streaming, width, inReply])
  }
  const count = async n => {
    try { await page.waitForFunction(n => document.querySelectorAll('math').length === n, n) }
    catch (error) { throw new Error(`Expected ${n} math nodes, got ${await page.locator('math').count()}: ${await page.locator('#fixture').innerText()}\n${errors.join('\n')}`, {cause:error}) }
    await page.evaluate(() => document.fonts.ready)
  }

  const rich = String.raw`# 数学公式 / Math

中文行内 $E=mc^2$，以及 \(x_1^2+\alpha\)，不会影响 **加粗：**正文。

$$\frac{a+b}{c}$$

\[\sqrt{x^2+y^2}\]

$$
\begin{aligned}
a &= b+c \\

d &= \sum_{i=1}^{n} i
\end{aligned}
$$

\[
\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}
\]

` + '```math\n\\int_0^1 x^2\\,dx = \\frac13\n```' + String.raw`

| Formula | Description |
| --- | --- |
| $\beta^2$ | Table math |

> Blockquote: $\gamma$.

- List: $\delta$.
`
  await render(rich)
  await count(10)
  assert.equal(await page.locator('[data-math-rendered=inline]').count(), 5)
  assert.equal(await page.locator('[data-math-rendered=display]').count(), 5)
  assert.equal(await page.locator('[data-math-fallback]').count(), 0)
  assert.equal(await page.locator('math').first().evaluate(e => e.namespaceURI), 'http://www.w3.org/1998/Math/MathML')
  assert.equal(await page.locator('annotation[encoding="application/x-tex"]').count(), 10)
  assert.ok(await page.locator('mfrac').first().evaluate(e => e.children[1].getBoundingClientRect().top > e.children[0].getBoundingClientRect().top), 'native fraction layout')
  assert.ok(await page.locator('mtable:not(.tml-jot) mtd').first().evaluate(e => parseFloat(getComputedStyle(e).paddingTop) > 0), 'matrix spacing survives Tailwind preflight')
  assert.ok(await page.evaluate(() => document.fonts.check('16px "Pith Math"')), 'bundled math font loads over file://')
  const familyOf = () => page.locator('math').first().evaluate(e => getComputedStyle(e).fontFamily)
  await page.evaluate(() => document.documentElement.style.setProperty('--app-font-math', "'STIX Two Math', 'Pith Math', math"))
  assert.ok((await familyOf()).includes('STIX Two Math'), 'the math font setting leads the formula stack')
  await page.evaluate(() => document.documentElement.style.removeProperty('--app-font-math'))
  const restored = await familyOf()
  assert.ok(restored.includes('Pith Math') && !restored.includes('STIX'), 'without the setting the bundled face is the default')
  for (const dark of [false, true]) {
    await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), dark)
    const colors = await page.locator('math').first().evaluate(e => [getComputedStyle(e).color, getComputedStyle(document.querySelector('#fixture > div')).color])
    assert.equal(colors[0], colors[1], 'math inherits current theme')
    if (process.env.PI_MATH_SCREENSHOT_DIR) {
      await mkdir(process.env.PI_MATH_SCREENSHOT_DIR, { recursive: true })
      await page.screenshot({path: join(process.env.PI_MATH_SCREENSHOT_DIR, dark ? 'dark.png' : 'light.png')})
    }
  }
  console.log('PASS: all delimiters, CJK, tables/lists/quotes, native MathML, light/dark, packaged fonts')

  // This exact paragraph previously rendered only its fourth formula. The
  // first three depend on common document macros absent from the math engine.
  await render(quantumMessage)
  await count(4)
  assert.equal(await page.locator('[data-math-fallback]').count(), 0)
  assert.deepEqual(await page.locator('annotation').allTextContents(), quantumSources)
  const quantumHTML = await page.locator('math').evaluateAll(nodes => nodes.map(node => node.outerHTML))
  await page.evaluate(source => {
    for (let i = 0; i <= source.length; i++) window.renderFixture(source.slice(0, i), true)
  }, quantumMessage)
  await count(4)
  assert.deepEqual(await page.locator('math').evaluateAll(nodes => nodes.map(node => node.outerHTML)), quantumHTML, 'all four reported quantum formulas agree after streaming')
  assert.deepEqual(await page.evaluate(() => window.caughtErrors), [], 'quantum macros do not introduce transient streaming failures')
  await page.reload()
  await page.waitForFunction(() => !!window.renderFixture)
  await render(quantumMessage)
  await count(4)
  assert.deepEqual(await page.locator('math').evaluateAll(nodes => nodes.map(node => node.outerHTML)), quantumHTML, 'all four quantum formulas render after a cold reopen')
  await page.evaluate(text => window.renderFileFixture(text), quantumMessage)
  await count(4)
  assert.equal(await page.locator('[data-math-fallback]').count(), 0, 'file Markdown shares the quantum defaults')
  await page.evaluate(source => window.renderNotebook(JSON.stringify({
    nbformat: 4, nbformat_minor: 5, metadata: {},
    cells: [{cell_type: 'markdown', metadata: {}, source: [source]}]
  })), quantumMessage)
  await count(4)
  assert.equal(await page.locator('[data-math-fallback]').count(), 0, 'notebook Markdown shares the quantum defaults')
  if (process.env.PI_MATH_SCREENSHOT_DIR) {
    await render(quantumMessage, false, 1040)
    await count(4)
    for (const dark of [false, true]) {
      await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), dark)
      await page.locator('#fixture').screenshot({path:join(process.env.PI_MATH_SCREENSHOT_DIR, `quantum-${dark?'dark':'light'}.png`)})
    }
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
  }
  console.log('PASS: exact reported quantum paragraph renders all four formulas during streaming, cold reopen, file and notebook previews')

  // The reported historical message uses mathtools' compact fenced matrix,
  // not a code span. Preserve the original annotation and every matrix cell.
  const reportedMatrix = String.raw`\frac12\begin{psmallmatrix} p&0&p&0\\ 0&0&0&0\\ p&0&1&-(1-p)\\ 0&0&-(1-p)&1-p \end{psmallmatrix}`
  const reportedMessage = `已改为正确矩阵 $${reportedMatrix}$ 并同步修正迹验证行。`
  await render(reportedMessage)
  await count(1)
  assert.equal(await page.locator('[data-math-fallback]').count(), 0)
  assert.equal(await page.locator('mtable > mtr').count(), 4)
  assert.equal(await page.locator('mtable > mtr > mtd').count(), 16)
  assert.equal(await page.locator('annotation').textContent(), reportedMatrix, 'compatibility retains original TeX for copying/accessibility')
  const reportedHTML = await page.locator('math').evaluate(node => node.outerHTML)
  await page.evaluate(source => {
    for (let i = 0; i <= source.length; i++) window.renderFixture(source.slice(0, i), true)
  }, reportedMessage)
  await count(1)
  assert.equal(await page.locator('math').evaluate(node => node.outerHTML), reportedHTML, 'streamed historical matrix matches the completed formula')
  await page.reload()
  await page.waitForFunction(() => !!window.renderFixture)
  await render(reportedMessage)
  await count(1)
  assert.equal(await page.locator('math').evaluate(node => node.outerHTML), reportedHTML, 'a cold reopen renders the historical matrix')
  await page.evaluate(text => window.renderFileFixture(text), reportedMessage)
  await count(1)
  assert.equal(await page.locator('[data-math-fallback]').count(), 0, 'file Markdown shares the compatibility layer')
  await page.evaluate(source => window.renderNotebook(JSON.stringify({
    nbformat: 4, nbformat_minor: 5, metadata: {},
    cells: [{cell_type: 'markdown', metadata: {}, source: [source]}]
  })), reportedMessage)
  await count(1)
  assert.equal(await page.locator('[data-math-fallback]').count(), 0, 'notebook Markdown shares the compatibility layer')

  const fences = [
    ['p', '(', ')'], ['b', '[', ']'], ['B', '{', '}'],
    ['v', '|', '|'], ['V', '‖', '‖']
  ]
  for (const [prefix, left, right] of fences) {
    for (const align of [null, 'c', 'l', 'r']) {
      const environment = `${prefix}smallmatrix${align ? '*' : ''}`
      const source = `\\begin{${environment}}${align ? `[${align}]` : ''}1&22\\\\[2pt]333&4\\end{${environment}}`
      await render(`$${source}$`)
      await count(1)
      assert.equal(await page.locator('[data-math-fallback]').count(), 0, environment)
      assert.equal(await page.locator('mtable > mtr > mtd').count(), 4)
      assert.deepEqual(await page.locator('math mo[fence=true][stretchy=true]').evaluateAll(nodes => nodes.map(node => node.textContent)), [left, right])
      assert.equal(await page.locator('annotation').textContent(), source)
      if (align === 'l' || align === 'r') {
        const expected = align === 'l' ? 'left' : 'right'
        assert.ok((await page.locator('mtable > mtr > mtd').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).textAlign))).every(value => value.includes(expected)), 'starred compact matrices align every column')
      }
    }
  }
  await render(String.raw`$\begin{smallmatrix*}[r]1&22\\333&4\end{smallmatrix*}$ $\begin{pmatrix}1&22\\333&4\end{pmatrix}$`)
  await count(2)
  const matrixSizes = await page.locator('math').evaluateAll(nodes => nodes.map(node => ({
    height: node.querySelector('mtable').getBoundingClientRect().height,
    font: parseFloat(getComputedStyle(node.querySelector('mn')).fontSize)
  })))
  assert.ok(matrixSizes[0].font < matrixSizes[1].font && matrixSizes[0].height < matrixSizes[1].height, 'aligned smallmatrix retains compact glyphs and rows')
  const nestedMatrix = String.raw`\begin{bsmallmatrix*}[r]\begin{psmallmatrix}1&2\\3&4\end{psmallmatrix}&5\\6&7\end{bsmallmatrix*}`
  await render(`$${nestedMatrix}$`)
  await count(1)
  assert.equal(await page.locator('mtable').count(), 2)
  assert.equal(await page.locator('mtable > mtr > mtd').count(), 8, 'nested matrices retain their own row/cell separators')
  const commentedMatrix = '\\begin{bsmallmatrix*}[r]1&2% \\end{bsmallmatrix*}\n\\\\3&\\text{a\\&b}\\end{bsmallmatrix*}'
  await render(`$$\n${commentedMatrix}\n$$`)
  await count(1)
  assert.equal(await page.locator('mtable > mtr > mtd').count(), 4, 'comments cannot close an environment or create cells')
  assert.equal(await page.locator('mtext').textContent(), 'a&b', 'braced text retains escaped ampersands')
  assert.equal(await page.locator('annotation').textContent(), commentedMatrix)

  for (const environment of ['cases*', 'dcases*', 'rcases*', 'drcases*']) {
    const source = `\\begin{${environment}}\\frac12&if $x>0$\\\\[2pt]0&otherwise\\end{${environment}}`
    await render(`$$\n${source}\n$$`)
    await count(1)
    assert.equal(await page.locator('[data-math-fallback]').count(), 0)
    const cells = page.locator('mtable > mtr > mtd')
    assert.equal(await cells.count(), 4)
    assert.ok((await cells.nth(1).textContent()).replace(/\u00a0/g, ' ').startsWith('if '), 'starred cases retain prose spacing')
    assert.equal(await cells.nth(1).locator('mi').textContent(), 'x', 'text columns can contain inline math')
    assert.equal(await cells.nth(3).locator('mtext').textContent(), 'otherwise', 'starred cases use a text condition column')
    assert.equal(await page.locator('annotation').textContent(), source)
  }
  for (const environment of ['eqnarray', 'eqnarray*']) {
    const source = `\\begin{${environment}}a&=&b+c\\\\d&\\le&e\\end{${environment}}`
    await render(`$$\n${source}\n$$`)
    await count(1)
    assert.equal(await page.locator('mtable > mtr').count(), 2)
    assert.equal(await page.locator('[data-math-fallback]').count(), 0)
    assert.equal(await page.locator('annotation').textContent(), source)
    assert.ok((await page.locator('math > semantics > :first-child').textContent()).includes('a=b+c'))
  }
  if (process.env.PI_MATH_SCREENSHOT_DIR) {
    const family = fences.map(([prefix]) => `$\\begin{${prefix}smallmatrix}1&2\\\\3&4\\end{${prefix}smallmatrix}$`).join('　')
    const aligned = ['l','c','r'].map(align => `$\\begin{psmallmatrix*}[${align}]1&22\\\\333&4\\end{psmallmatrix*}$`).join('　')
    await render(`# Math compatibility\n\n${reportedMessage}\n\nCompact fences: ${family}\n\nLeft / center / right: ${aligned}\n\n` + String.raw`$$
f(x)=\begin{dcases*}\frac12&if $x>0$\\0&otherwise\end{dcases*}
$$

$\mathds{1}+\mathbbm{R},\quad\diag A,\quad\Cov(X,Y),\quad\esssup_x f(x)$

$$
\begin{eqnarray*}a&=&b+c\\d&\le&e\end{eqnarray*}
$$`, false, 820)
    await count(12)
    for (const dark of [false, true]) {
      await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), dark)
      await page.locator('#fixture').screenshot({path:join(process.env.PI_MATH_SCREENSHOT_DIR, `compatibility-${dark?'dark':'light'}.png`)})
    }
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
  }
  console.log('PASS: historical matrix streaming/reopen/file/notebook; compact fences and l/c/r columns, nesting, starred text cases and legacy equation arrays')

  const mathBody = () => page.locator('math').evaluate(node => {
    const copy = node.cloneNode(true)
    copy.querySelector('annotation')?.remove()
    return copy.outerHTML
  })
  const aliases = [
    [String.raw`\mathds{1}+\mathbbm{R}`, String.raw`\mathbb{1}+\mathbb{R}`],
    [String.raw`\ii^{2k}`, String.raw`i^{2k}`],
    [String.raw`\proj{x+\ii^k y}`, String.raw`\ket{x+i^k y}\!\bra{x+i^k y}`],
    [String.raw`\newcommand{\ii}{\mathrm{i}}\ii^2`, String.raw`\mathrm{i}^2`],
    [String.raw`\newcommand{\proj}[1]{\operatorname{proj}(#1)}\proj{x}`, String.raw`\operatorname{proj}(x)`],
    [String.raw`\providecommand{\proj}[1]{\ketbra{#1}{#1}}\proj{x}`, String.raw`\ketbra{x}{x}`],
    [String.raw`\mspace{2mu}x`, String.raw`\mskip{2mu}x`],
    [String.raw`\esssup_x f+\essinf_y g`, String.raw`\operatorname*{ess\,sup}_x f+\operatorname*{ess\,inf}_y g`],
    ...['diag','Diag','nullity','Var','Cov','cov','Corr','corr','Span','sech','csch','arccot','arcsec','arccsc','arcsinh','arccosh','arctanh','arsinh','arcosh','artanh','erfc']
      .map(name => [`\\${name}(x)`, `\\operatorname{${name}}(x)`]),
    [String.raw`\DeclareMathOperator{\custom}{custom}\custom(x)`, String.raw`\operatorname{custom}(x)`],
    [String.raw`\DeclareMathOperator*{\custom}{custom}\custom_x f(x)`, String.raw`\operatorname*{custom}_x f(x)`],
    [String.raw`\newcommand{\diag}{\text{custom}}\diag A`, String.raw`\text{custom}A`],
    [String.raw`\providecommand{\Cov}{\text{custom}}\Cov(X,Y)`, String.raw`\text{custom}(X,Y)`],
    [String.raw`\newcommand*{\custom}[1]{#1^2}\custom{x}`, String.raw`x^2`],
    [String.raw`\def\env{psmallmatrix}\begin{\env}1\end{psmallmatrix}`, String.raw`\begin{psmallmatrix}1\end{psmallmatrix}`]
  ]
  for (const [source, equivalent] of aliases) {
    await render(`$$\n${source}\n$$`)
    await count(1)
    assert.equal(await page.locator('[data-math-fallback]').count(), 0, source)
    assert.equal(await page.locator('annotation').textContent(), source)
    const actual = await mathBody()
    await render(`$$\n${equivalent}\n$$`)
    await count(1)
    assert.equal(await mathBody(), actual, 'compatible commands retain the equivalent native MathML')
  }
  await render(String.raw`$\gdef\Cov{\text{custom}}\Cov(X,Y)$`)
  await count(1)
  assert.equal(await page.locator('mtext').textContent(), 'custom')
  await render(String.raw`$\Cov(X,Y)$`)
  await count(1)
  assert.equal(await page.locator('mtext').count(), 0, 'a formula cannot redefine the next formula’s aliases')
  assert.equal(await page.locator('mi').first().textContent(), 'Cov')
  await render(String.raw`$\verb|\begin{psmallmatrix}|+\begin{psmallmatrix}1\end{psmallmatrix}$`)
  await count(1)
  assert.equal(await page.locator('mtext').textContent(), String.raw`\begin{psmallmatrix}`, 'verbatim TeX retains literal environment syntax')
  await render('`$' + reportedMatrix + '$`\n\n```tex\n' + reportedMatrix + '\n```')
  assert.equal(await page.locator('math').count(), 0, 'compatibility only applies to parser-produced formulas')
  assert.equal(await page.locator('[data-inline-code]').textContent(), `$${reportedMatrix}$`)
  console.log('PASS: double-struck font/spacing/operator aliases, declared operators, explicit macro precedence, formula isolation and literal code/verb')

  const syntax = `Tutor<br>Email<br />Date<BR/>Place

2. Second step

$$x^2$$

3. Third step

| Left | Right |
| :--- | ---: |
| value | 42 |

- [x] Done
- [ ] Pending

[reference](https://example.com "Link title")

\`<br>\` &lt;br&gt; <b>inert</b>

- [x] Task with paragraphs

  Its second paragraph.`
  await render(syntax)
  await count(1)
  assert.equal(await page.locator('#fixture p').first().locator('br').count(), 3, 'only parsed bare HTML breaks become line breaks')
  assert.deepEqual(await page.locator('#fixture ol').evaluateAll(nodes => nodes.map(node => node.start)), [2, 3], 'separate ordered lists keep source start values')
  assert.equal(await page.locator('#fixture th').last().evaluate(node => getComputedStyle(node).textAlign), 'right', 'GFM header alignment survives')
  assert.equal(await page.locator('#fixture td').last().evaluate(node => getComputedStyle(node).textAlign), 'right', 'GFM cell alignment survives')
  assert.deepEqual(await page.locator('#fixture ul li').evaluateAll(nodes => nodes.map(node => {
    const checkbox = node.querySelector('input')
    return [getComputedStyle(node).listStyleType, checkbox.checked, checkbox.disabled]
  })), [['none', true, true], ['none', false, true], ['none', true, true]], 'task items have only read-only checkbox markers')
  const markers = await page.getByRole('checkbox').evaluateAll(checkboxes => checkboxes.map(checkbox => {
    const probe = document.createElement('span')
    probe.style.cssText = 'display:inline-block;inline-size:0;block-size:1cap'
    checkbox.closest('p, li').prepend(probe)
    const cap = probe.getBoundingClientRect()
    const { top, width, height } = checkbox.getBoundingClientRect()
    const { appearance, borderTopLeftRadius, cornerShape } = getComputedStyle(checkbox)
    probe.remove()
    return { appearance, width, height, radius: parseFloat(borderTopLeftRadius), cornerShape, offset: top + height / 2 - (cap.top + cap.height / 2) }
  }))
  assert.equal(markers.length, 3)
  for (const { appearance, width, height, radius, cornerShape, offset } of markers) {
    assert.equal(appearance, 'none', `the checkbox paints its themed shape`)
    assert.equal(width, height, `the marker has equal sides`)
    assert.ok(radius >= width / 2 && cornerShape === 'superellipse(1)', `the marker is a true circle`)
    assert.ok(Math.abs(offset) <= 0.75, `the marker aligns with the first line of text (offset ${offset}px)`)
  }
  assert.equal(await page.locator('#fixture a').getAttribute('title'), 'Link title', 'link titles survive the component adapter')
  assert.equal(await page.locator('#fixture code').last().textContent(), '<br>', 'code stays literal')
  assert.ok((await page.locator('#fixture').textContent()).includes('<br>'), 'escaped HTML stays literal')
  assert.equal(await page.locator('#fixture b').count(), 0, 'other raw HTML remains inert')
  await render('Before\n\n<br>\n\nAfter')
  assert.equal(await page.locator('#fixture br').count(), 1, 'standalone bare break renders')
  const syntaxNotebook = JSON.stringify({ cells: [{ cell_type: 'markdown', source: [
    'Tutor<br>\nEmail<br />\nDate\n\n',
    '1. First\n\n$$x$$\n\n2. Second\n'
  ] }] })
  await page.evaluate(text => window.renderNotebook(text), syntaxNotebook)
  assert.equal(await page.locator('[data-notebook-markdown] br').count(), 2, 'notebook cells use the same safe breaks')
  assert.deepEqual(await page.locator('[data-notebook-markdown] ol').evaluateAll(nodes => nodes.map(node => node.start)), [1, 2], 'notebook list numbering survives intervening math')
  console.log('PASS: Markdown/notebook breaks and list starts; GFM table alignment, task markers, titles and inert HTML')

  const longProse = '这段较长的中文说明可以自动换行。' + ' Long prose can wrap at word boundaries.'.repeat(2)
  const longCode = `\`${'longidentifier'.repeat(8)}\``
  const tableSource = [
    '## Table layout', '',
    '| Details | Status |', '| --- | ---: |', `| ${longProse} | Ready |`, `| ${longCode} | Ready |`, '',
    'First paragraph.', '', 'Second paragraph.', '',
    '| 小问 | 说明 | 阶段 | 公式 | 产出 |', '| --- | --- | :---: | --- | --- |',
    `| 1(a) | ${longProse} | **已完成** | ${String.raw`$\frac{1+x^2}{1+y^2}$`} | ${longProse} |`, '',
    '---'
  ].join('\n')
  const assertTableLayout = async (surface) => {
    const geometry = await page.locator('#fixture table').evaluateAll(tables => {
      const lineCount = node => {
        const range = document.createRange()
        range.selectNodeContents(node)
        return new Set([...range.getClientRects()].map(rect => rect.top)).size
      }
      const [first, second] = tables
      const top = first.parentElement
      const bottom = second.parentElement
      const before = top.nextElementSibling
      const after = bottom.previousElementSibling
      const gap = (a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().bottom
      const halfLeading = (before.getBoundingClientRect().height - parseFloat(getComputedStyle(before).fontSize)) / 2
      const [prose, code] = first.tBodies[0].rows
      const mathCells = [...second.tBodies[0].rows[0].cells]
      const baselines = mathCells.map(cell => {
        const marker = document.createElement('span')
        marker.style.cssText = 'display:inline-block;inline-size:0;block-size:0;vertical-align:baseline'
        cell.firstElementChild.prepend(marker)
        const top = marker.getBoundingClientRect().top
        marker.remove()
        return top
      })
      const rule = getComputedStyle(first.closest('[data-markdown]').querySelector('hr'))
      return {
        paragraphGap: gap(before, after) + 2 * halfLeading,
        tableGaps: [gap(top.previousElementSibling, top), gap(top, before), gap(after, bottom)].map(g => g + halfLeading),
        widths: tables.map(table => [table.parentElement.scrollWidth, table.parentElement.clientWidth]),
        fontSteps: tables.map(table => parseFloat(getComputedStyle(table.closest('[data-markdown]')).fontSize) - parseFloat(getComputedStyle(table).fontSize)),
        proseLines: lineCount(prose.cells[0].firstElementChild),
        codeLines: lineCount(code.querySelector('code')),
        shortLines: [prose.cells[1], code.cells[1], mathCells[0], mathCells[2]].map(cell => lineCount(cell.firstElementChild)),
        alignments: [getComputedStyle(prose.cells[1]).textAlign, getComputedStyle(mathCells[2]).textAlign],
        baselineVariation: Math.max(...baselines) - Math.min(...baselines),
        ruleWidth: rule.borderBlockStartWidth,
        shading: [...first.querySelectorAll('thead, tbody, tr, th, td')].map(node => getComputedStyle(node).backgroundColor),
        hairlines: [...prose.cells, ...code.cells].every(cell => {
          const style = getComputedStyle(cell)
          return style.borderBlockStartStyle === 'solid' && style.borderBlockStartWidth === (window.devicePixelRatio >= 2 ? '0.5px' : '1px')
        }),
        header: getComputedStyle(prose.cells[0]).borderBlockStartColor,
        body: getComputedStyle(code.cells[0]).borderBlockStartColor,
        dark: document.documentElement.classList.contains('dark'),
        frameWidths: [first, first.parentElement, ...first.querySelectorAll('th, td')].map(node => {
          const style = getComputedStyle(node)
          const widths = [style.borderInlineStartWidth, style.borderInlineEndWidth, style.borderBlockEndWidth]
          if (!node.matches('td')) widths.push(style.borderBlockStartWidth)
          return widths
        })
      }
    })
    assert.ok(geometry.tableGaps.every(gap => Math.abs(gap - geometry.paragraphGap) < 1),
      `${surface}: heading/table and prose/table gaps ${geometry.tableGaps} match paragraph spacing ${geometry.paragraphGap}`)
    assert.ok(geometry.widths.every(([width, available]) => width <= available + 1), `${surface}: tables fit ${JSON.stringify(geometry.widths)}`)
    assert.deepEqual(geometry.fontSteps, [1, 1], `${surface}: table text tracks prose one pixel smaller`)
    assert.ok(geometry.proseLines > 1 && geometry.codeLines > 1, `${surface}: prose and unbroken code wrap`)
    assert.deepEqual(geometry.shortLines, [1, 1, 1, 1], `${surface}: short columns keep one line`)
    assert.deepEqual(geometry.alignments, ['right', 'center'], `${surface}: GFM alignments survive`)
    assert.ok(geometry.baselineVariation < 0.5, `${surface}: tall math and text share the first baseline`)
    assert.equal(geometry.ruleWidth, '1px', `${surface}: standalone Markdown rule stays visible`)
    assert.ok(geometry.shading.every(color => color === 'rgba(0, 0, 0, 0)'), `${surface}: no header or row shading`)
    assert.ok(geometry.hairlines, `${surface}: all table dividers occupy one hairline`)
    assert.equal(geometry.header, geometry.dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.12)', `${surface}: stronger header separator`)
    assert.equal(geometry.body, geometry.dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.1)', `${surface}: subtle body separators`)
    assert.ok(geometry.frameWidths.flat().every(width => width === '0px'), `${surface}: no outer frame or vertical separators`)
  }
  await render(tableSource, true, 320)
  await count(1)
  await assertTableLayout('narrow streaming reply')
  await render(tableSource, false, 320)
  await count(1)
  await assertTableLayout('narrow settled reply')
  await page.locator('#fixture').evaluate(node => { node.style.width = '720px' })
  await page.evaluate(() => document.documentElement.style.setProperty('--app-text-content', '20px'))
  await assertTableLayout('resized reply with larger text')
  await page.evaluate(() => document.documentElement.style.removeProperty('--app-text-content'))
  await page.evaluate(text => window.renderFileFixture(text), tableSource)
  await count(1)
  await assertTableLayout('Markdown file')
  await page.evaluate(text => window.renderNotebook(JSON.stringify({ cells: [{ cell_type: 'markdown', source: text }] }), 360), tableSource)
  await count(1)
  await assertTableLayout('notebook Markdown')
  if (process.env.PI_MATH_SCREENSHOT_DIR) {
    await render(tableSource, false, 540)
    await count(1)
    for (const dark of [false, true]) {
      await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), dark)
      await page.locator('#fixture').screenshot({ path: join(process.env.PI_MATH_SCREENSHOT_DIR, `tables-${dark ? 'dark' : 'light'}.png`) })
    }
  }

  const wideTable = ['Key', '---', 'Ready'].map(value => `| ${Array(40).fill(value).join(' | ')} |`).join('\n')
  await render(wideTable, false, 320)
  await page.evaluate(() => {
    window.setFixtureLocale('en')
    Object.assign(document.querySelector('#fixture').style, { height: '96px', overflowY: 'auto' })
  })
  const wideViewport = page.getByRole('region', { name: 'Scrollable table' })
  await wideViewport.waitFor()
  assert.ok(await wideViewport.evaluate(viewport => [...viewport.querySelector('table').rows].every(row => {
    const content = row.cells[0].firstElementChild
    return content.getBoundingClientRect().height <= parseFloat(getComputedStyle(content).lineHeight) + 1
  })), 'wide tables retain one line for short labels and values')
  const startMask = await wideViewport.evaluate(viewport => getComputedStyle(viewport).maskImage)
  assert.notEqual(startMask, 'none', 'the obscured edge fades')
  const movement = await wideViewport.evaluate(viewport => {
    const cell = viewport.querySelector('td')
    const wheel = deltas => cell.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...deltas }))
    wheel({ shiftKey: true, deltaMode: 1, deltaY: 1 })
    const shifted = viewport.scrollLeft
    wheel({ deltaX: -8, deltaY: 16 })
    return [shifted, viewport.scrollLeft, viewport.closest('#fixture').scrollTop]
  })
  assert.deepEqual(movement, [16, 8, 16], 'Shift and diagonal wheel input scroll the table and reader independently')
  await wideViewport.evaluate(viewport => { viewport.scrollLeft = viewport.scrollWidth })
  await page.waitForFunction(mask => getComputedStyle(document.querySelector('[data-markdown-table]')).maskImage !== mask, startMask)
  // The hidden Electron window needs focus for Chromium's native arrow-key scrolling.
  const keyboard = await page.context().newCDPSession(page)
  await keyboard.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await page.keyboard.press('Tab')
  assert.ok(await wideViewport.evaluate(viewport => viewport === document.activeElement), 'overflowing tables participate in keyboard navigation')
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(() => {
    const viewport = document.activeElement
    return viewport.matches('[data-markdown-table]') && viewport.scrollLeft < viewport.scrollWidth - viewport.clientWidth - 1
  })
  await keyboard.detach()
  await page.locator('#fixture').evaluate(node => {
    node.style.removeProperty('height')
    node.style.removeProperty('overflow-y')
  })
  console.log('PASS: responsive Markdown tables, short columns, typography, baselines, horizontal separators and overflow navigation')

  await render('X<sup>2</sup> H<sub>2</sub>O <mark>**key** <sup>3</sup></mark> <kbd>Ctrl</kbd> <ins>new</ins> <del>old</del> <u>under</u> <s>gone</s>')
  assert.equal(await page.locator('#fixture sup').first().textContent(), '2')
  assert.equal(await page.locator('#fixture sub').textContent(), '2')
  assert.equal(await page.locator('#fixture mark strong').textContent(), 'key', 'safe tags retain their parsed Markdown children')
  assert.equal(await page.locator('#fixture mark sup').textContent(), '3', 'safe inline tags nest')
  for (const [tag, text] of [['kbd','Ctrl'],['ins','new'],['del','old'],['u','under'],['s','gone']]) {
    assert.equal(await page.locator(`#fixture ${tag}`).textContent(), text)
  }
  await render('`<sup>2</sup>` &lt;sub&gt;3&lt;/sub&gt; \\<sup>escaped\\</sup> <sup onclick="window.injected=true">4</sup> <sup><sub>5</sup>6</sub>')
  assert.equal(await page.locator('#fixture sup,#fixture sub').count(), 0, 'code, escaped tags, attributes and crossed tags remain literal')
  assert.ok((await page.locator('#fixture').textContent()).includes('<sup onclick="window.injected=true">'))
  await render('x <script>window.injected=true</script> <img src="x" onerror="window.injected=true"> y')
  assert.equal(await page.locator('#fixture script,#fixture img').count(), 0, 'unsupported raw HTML remains inert')
  assert.equal(await page.evaluate(() => window.injected), undefined)
  const inlineStreaming = '<mark>left <sup>2</sup> **right**</mark>'
  await page.evaluate(source => { for(let i=0;i<=source.length;i++) window.renderFixture(source.slice(0,i),true) }, inlineStreaming)
  assert.equal(await page.locator('#fixture mark sup').textContent(), '2')
  assert.equal(await page.locator('[data-markdown-fallback]').count(), 0, 'unfinished inline tags are safe while streaming')
  console.log('PASS: balanced inline sup/sub/mark/kbd/ins/del/u/s; nested Markdown, code/attribute isolation and streaming')

  const quotes = ['NOTE','TIP','IMPORTANT','WARNING','CAUTION'].map(kind => `> [!${kind}]\n> **Body** with $x$ and [link](https://example.com)\n>\n> - item`).join('\n\n')
  await render(quotes)
  await count(5)
  assert.deepEqual(await page.locator('[data-markdown-alert]').evaluateAll(nodes=>nodes.map(node=>node.dataset.markdownAlert)), ['note','tip','important','warning','caution'])
  assert.equal(await page.locator('[data-markdown-alert] strong').count(), 5)
  assert.equal(await page.locator('[data-markdown-alert] li').count(), 5, 'alerts retain their block children')
  await page.evaluate(() => window.setFixtureLocale('zh-CN'))
  await page.waitForFunction(() => document.querySelector('[data-markdown-alert-title]')?.textContent === '提示')
  await page.evaluate(() => window.setFixtureLocale('zh-TW'))
  await page.waitForFunction(() => document.querySelector('[data-markdown-alert-title]')?.textContent === '提示')
  await page.evaluate(() => window.setFixtureLocale('en'))
  await page.waitForFunction(() => document.querySelector('[data-markdown-alert-title]')?.textContent === 'Note')
  await render('> \\[!NOTE]\n> Literal\n\n> [!UNKNOWN]\n> Literal\n\n`[!TIP]`')
  assert.equal(await page.locator('[data-markdown-alert]').count(), 0, 'escaped, unknown and code markers remain ordinary content')
  console.log('PASS: five GitHub alert kinds, localized titles, Markdown/math children and literal markers')

  const softQuote = '> **arXiv**: 1706.03762\n> **会议**: NIPS 2017\n> **版权说明**: Attribution.'
  await render(softQuote)
  assert.equal(await page.locator('#fixture blockquote br').count(), 0, 'chat keeps CommonMark soft breaks')
  await page.evaluate(text => window.renderFileFixture(text), softQuote)
  assert.equal(await page.locator('#fixture blockquote br').count(), 2, 'file prose keeps each source line')
  await page.evaluate(text => window.renderFileFixture(text), 'first<br>\nsecond\nthird\n\n`code\nline`\n\n```text\nkeep\nlines\n```\n\n$$\nx\n=\ny\n$$')
  await count(1)
  assert.equal(await page.locator('#fixture p').first().locator('br').count(), 2, 'explicit br followed by newline does not duplicate a break')
  assert.equal(await page.locator('#fixture [data-inline-code]').textContent(), 'code line', 'inline code follows parser whitespace rules')
  await page.evaluate(() => {
    window.originalClipboardWrite = navigator.clipboard.writeText
    navigator.clipboard.writeText = async text => { window.copiedCode = text }
  })
  await page.getByRole('button',{name:'Copy code',exact:true}).click()
  assert.equal(await page.evaluate(()=>window.copiedCode), 'keep\nlines', 'copying fenced code retains its original bytes')
  await page.evaluate(() => { navigator.clipboard.writeText = window.originalClipboardWrite })
  console.log('PASS: file-only soft breaks, explicit break deduplication and code/math isolation')

  const paper = '# Paper\n\n[Methods](#methods)\n\n| Author | Unit |\n| --- | --- |\n| Ashish<sup>∗</sup>[^equal] | Brain |\n| Aidan<sup>∗ †</sup>[^affil] | Toronto |\n\n' + softQuote + '\n\n## Methods\n\nAgain[^equal].\n\n' + Array.from({length:22},(_,index)=>`Paragraph ${index}: read the paper.`).join('\n\n') + '\n\n[^equal]: Equal contribution.\n\n    Second paragraph with $q_k$.\n\n[^affil]: Work at Brain.'
  await page.evaluate(text => window.renderFileFixture(text,2), paper)
  await count(2)
  assert.equal(await page.locator('[data-file-markdown]').first().locator('td sup').count(), 4, 'author marks and footnote references both render as superscripts')
  const ids = await page.locator('#fixture [id]').evaluateAll(nodes=>nodes.map(node=>node.id))
  assert.equal(new Set(ids).size, ids.length, 'separate Markdown regions use unique footnote IDs')
  assert.equal(await page.locator('[data-footnote-ref]').count(), 6)
  assert.equal(await page.locator('[data-footnote-backref]').count(), 6, 'repeated references retain every backlink')
  const heading = page.locator('[data-footnotes] h2').first()
  assert.equal(await heading.textContent(), 'Footnotes')
  assert.ok(await heading.evaluate(node => node.getBoundingClientRect().width <= 1 && node.getBoundingClientRect().height <= 1), 'the accessibility label is visually hidden')
  assert.equal(await page.locator('[data-footnotes]').first().evaluate(node=>parseFloat(getComputedStyle(node).fontSize) < parseFloat(getComputedStyle(node.closest('[data-markdown]')).fontSize)), true, 'footnotes have an annotation scale')
  assert.equal(await page.locator('[data-footnotes]').first().locator('li').first().locator('p').count(), 2, 'multi-paragraph footnotes retain block boundaries')
  assert.equal(await page.locator('[data-footnote-ref]').first().getAttribute('aria-describedby'), await heading.getAttribute('id'))
  const second = page.locator('[data-file-markdown]').nth(1)
  await second.locator('[data-footnote-ref]').first().focus()
  await second.locator('[data-footnote-ref]').first().press('Enter')
  assert.ok(await second.evaluate(node=>node.scrollTop > 0), 'a reference scrolls its own file pane to the footnote')
  assert.equal(await page.locator('[data-file-markdown]').first().evaluate(node=>node.scrollTop), 0, 'the neighboring pane does not scroll')
  const activeFootnote = await page.evaluate(()=>document.activeElement.id)
  assert.equal(activeFootnote, await second.locator('[data-footnotes] li').first().getAttribute('id'))
  await second.locator('[data-footnote-backref]').first().focus()
  await second.locator('[data-footnote-backref]').first().press('Enter')
  assert.equal(await page.evaluate(()=>document.activeElement.id), await second.locator('[data-footnote-ref]').first().getAttribute('id'), 'a backlink restores focus to its exact reference')
  await second.locator('a[href="#methods"]').click()
  assert.equal(await page.evaluate(()=>document.activeElement.textContent), 'Methods', 'table-of-contents heading navigation still works')
  for (const [locale,label,back] of [['zh-CN','脚注','返回引用'],['zh-TW','註腳','返回引用'],['en','Footnotes','Back to reference']]) {
    await page.evaluate(locale=>window.setFixtureLocale(locale),locale)
    await page.waitForFunction(label=>document.querySelector('[data-footnotes] h2')?.textContent===label,label)
    assert.ok((await page.locator('[data-footnote-backref]').first().getAttribute('aria-label')).startsWith(back))
  }
  if (process.env.PI_MATH_SCREENSHOT_DIR) {
    for (const dark of [false,true]) {
      await page.evaluate(dark=>document.documentElement.classList.toggle('dark',dark),dark)
      await second.screenshot({path:join(process.env.PI_MATH_SCREENSHOT_DIR,`file-markdown-${dark?'dark':'light'}.png`)})
    }
  }
  await page.evaluate(text=>window.renderFileFixture(text),paper.replaceAll('[^equal]','[^共同贡献]'))
  await page.locator('[data-footnote-ref]').first().click()
  assert.equal(await page.evaluate(()=>document.activeElement.id),await page.locator('[data-footnotes] li').first().getAttribute('id'),'encoded non-ASCII footnote IDs resolve without losing their literal form')
  await page.locator('[data-footnote-backref]').first().click()
  assert.equal(await page.evaluate(()=>document.activeElement.id),await page.locator('[data-footnote-ref]').first().getAttribute('id'),'non-ASCII footnote backlinks return to the reference')
  console.log('PASS: file author marks, footnote scale/hidden labels/localization, unique IDs, repeated references and scoped keyboard navigation')

  await page.evaluate(source => {
    for (let i = 0; i <= source.length; i++) window.renderFixture(source.slice(0, i), true)
  }, commandFirst)
  await count(2)
  assert.equal(await page.locator('[data-markdown-fallback]').count(), 0)
  assert.deepEqual(await page.evaluate(() => window.caughtErrors), [], 'no transient failures while streaming')
  const beforeReload = await page.locator('math').evaluateAll(nodes => nodes.map(e => e.outerHTML))
  await page.reload()
  await page.waitForFunction(() => !!window.renderFixture)
  await render(commandFirst)
  await count(2)
  assert.deepEqual(await page.locator('math').evaluateAll(nodes => nodes.map(e => e.outerHTML)), beforeReload, 'cold rendering agrees with streamed rendering')
  for (const text of sessionTexts) {
    await render(text)
    assert.equal(await page.locator('[data-markdown-fallback]').count(), 0, 'reported session renders without block-level fallback')
  }
  console.log('PASS: command-first formulas stream and reopen without exceptions')

  await render('**Healthy history**\n\nnormal tail', true)
  await page.evaluate(() => { window.healthyBlock = document.querySelector('#fixture strong') })
  const broken = '<!--math-check-fail-->\n<img src=x onerror=alert(1)> $x$'
  await render('**Healthy history**\n\n' + broken, true)
  assert.equal(await page.locator('[data-markdown-fallback]').textContent(), broken, 'a failed block shows escaped original source')
  assert.equal(await page.locator('#fixture img').count(), 0)
  assert.equal(await page.evaluate(() => window.healthyBlock === document.querySelector('#fixture strong')), true, 'a bad tail does not unmount healthy history')
  await render('**Healthy history**\n\nrecovered $x$', true)
  await count(1)
  assert.equal(await page.locator('[data-markdown-fallback]').count(), 0, 'next delta resets the failed block')
  assert.equal(await page.evaluate(() => window.healthyBlock === document.querySelector('#fixture strong')), true)
  assert.deepEqual(await page.evaluate(() => window.caughtErrors), ['Injected Markdown parser failure'])
  await page.evaluate(() => { window.caughtErrors.length = 0 })
  console.log('PASS: parser failure stays local, preserves readable source/history and recovers on the next delta')

  await render('金额 $5 和 $10；$20.50–$30\n\n转义 \\$x\\$\n\n`$code$` 和 `\\(code\\)`\n\n```ts\nconst price = "$100"; // \\(literal\\)\n```\n\n    $indented$\n\n[link](https://example.com/$path$)\n\n\\\\(escaped\\\\)')
  assert.equal(await page.locator('math').count(), 0, 'currency, escapes, code and link destinations stay literal')
  assert.ok((await page.locator('#fixture').innerText()).includes('$5 和 $10'))
  await render('金额 $5 and $x$ and $10 plus $y$；$\\text{\\$10}$')
  await count(3)
  await render(String.raw`$2x$ 与 $x + y$，\(x_{a_b} + \text{中文}\)；（https://example.com/），正文`)
  await count(3)
  assert.equal(await page.locator('a').getAttribute('href'), 'https://example.com/', 'CJK autolink behavior survives')

  const streamingUrl = 'https://favicon-fixture.test/complete'
  await render(streamingUrl.slice(0, -3), true)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.deepEqual(await page.evaluate(() => window.faviconLookups), [], 'a bare URL prefix does not start network discovery')
  await render(`${streamingUrl} next`, true)
  await page.waitForFunction(() => document.querySelector('#fixture a img')?.naturalWidth > 0)
  assert.deepEqual(await page.evaluate(() => window.faviconLookups), [streamingUrl], 'the finished URL acquires its icon while the message is still streaming')
  const delimitedUrl = 'https://favicon-fixture.test/delimited'
  await render(`[Website](${delimitedUrl})`, true)
  await page.waitForFunction(url => document.querySelector('#fixture a')?.href === url && document.querySelector('#fixture a img')?.naturalWidth > 0, delimitedUrl)
  assert.deepEqual(await page.evaluate(() => window.faviconLookups), [streamingUrl, delimitedUrl], 'a parsed delimited link can load at the live edge')
  await render('A different block')
  assert.ok(await page.evaluate(url => {
    window.renderFixture(url, true)
    return document.querySelector('#fixture a img')?.getAttribute('src')?.startsWith('data:image/svg+xml;base64,')
  }, streamingUrl), 'a warm icon renders with the first streamed text')

  const locations = [
    ['Select', '</src/select.tsx#L416>', 'Select (line 416)'],
    ['**ModelPicker**', 'src/ModelPicker.tsx#L404', 'ModelPicker (line 404)'],
    ['任务编辑器', 'src/Editor.tsx:229:3', '任务编辑器 (line 229)'],
    ['styles.css:621', 'styles.css#L619-L622', 'styles.css (lines 619-622)'],
    ['`select.tsx:343–357`', 'select.tsx#L343-L357', 'select.tsx (lines 343-357)'],
    ['**Editor**: 18 – 24', 'Editor.tsx:18-24', 'Editor (lines 18-24)'],
    ['View#L12', 'View.tsx#L12', 'View (line 12)'],
    ['File（line 8）', 'File.ts#L8', 'File (line 8)'],
    ['main.ts:15', 'src/main.ts', 'main.ts (line 15)'],
    ['Issue #12', 'notes.md', 'Issue #12'],
    ['Guide', 'notes.md#overview', 'Guide'],
    ['Section', '#L12', 'Section'],
    ['Website', delimitedUrl + '#L12', 'Website']
  ]
  const locationLinks = locations.map(([text, href]) => `[${text}](${href})`).join('、')
  for (const [locale, streaming] of [['en', true], ['zh-CN', false], ['zh-TW', false]]) {
    await page.evaluate(locale => window.setFixtureLocale(locale), locale)
    await render(`| Location |\n| --- |\n| ${locationLinks} |`, streaming, 220)
    assert.deepEqual(await page.locator('td a').allTextContents(), locations.map(([, , text]) => text),
      `${locale}: local links show the target line or range once, with consistent English notation`)
    assert.deepEqual(await page.locator('td a strong').allTextContents(), ['ModelPicker', 'Editor'])
    assert.equal(await page.locator('td a code').textContent(), 'select.tsx')
  }
  await page.evaluate(() => window.setFixtureLocale('en'))

  const details = '说明文字可以在单元格中自然折行。'
  for (const content of [locationLinks, details.repeat(10)]) {
    await render(`| Severity | Location | Before | After | Why |\n| --- | --- | --- | --- | --- |\n| MEDIUM | ${content} | ${details} | ${details} | ${details} |`, false, 752)
    const widths = await page.locator('td').evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().width))
    assert.ok(widths[1] > 1.5 * Math.max(...widths.slice(2)), `dense links and prose receive more room: ${widths}`)
    assert.ok(widths.slice(2).every(width => width > widths[1] / 3), `neighboring columns retain readable widths: ${widths}`)
  }

  const fileLink = '[Select](select.tsx#L416)'
  const websiteLink = `[Select website](${delimitedUrl})`
  for (const [first, second] of [[fileLink, websiteLink], [websiteLink, fileLink]]) {
    const links = `${first}、${second}`
    await render(`${links}\n\n| Links |\n| --- |\n| ${links} |`)
    await page.waitForFunction(() => document.querySelectorAll('#fixture a img').length === 4)
    const layout = await page.locator('#fixture p, #fixture td > div').evaluateAll(blocks => blocks.map(block => {
      const [firstIcon, secondIcon] = block.querySelectorAll('a img')
      const link = secondIcon.closest('a')
      const start = document.createTreeWalker(link, NodeFilter.SHOW_TEXT).nextNode()
      const firstLetter = document.createRange()
      firstLetter.setStart(start, 0)
      firstLetter.setEnd(start, 1)
      const together = () => {
        const icon = secondIcon.getBoundingClientRect()
        const letter = firstLetter.getBoundingClientRect()
        return letter.top < icon.bottom && letter.bottom > icon.top
      }
      const iconEnd = secondIcon.getBoundingClientRect().right - block.getBoundingClientRect().left
      block.style.minInlineSize = '0'
      // With room for just the icon, the label and icon start on the next line.
      block.style.inlineSize = `${Math.ceil(iconEnd) + 1}px`
      const movesTogether = together() && secondIcon.getBoundingClientRect().top >= firstIcon.getBoundingClientRect().bottom
      // With room for the name after 、, use it and continue the label below.
      block.style.inlineSize = `${Math.ceil(iconEnd) + 55}px`
      const usesRemainder = together() && secondIcon.getBoundingClientRect().top < firstIcon.getBoundingClientRect().bottom &&
        link.getClientRects().length > 1 && block.scrollWidth <= block.clientWidth
      block.style.removeProperty('inline-size')
      block.style.removeProperty('min-inline-size')
      return movesTogether && usesRemainder
    }))
    assert.deepEqual(layout, [true, true], 'links use the remaining space without stranding an icon in prose or tables')
  }
  const longLabel = `src/${'nested/'.repeat(20)}ExtensionsSection.tsx`
  await render(`[${longLabel}:106](${longLabel}:106)`, false, 240)
  assert.ok(await page.getByRole('link', { name: longLabel + ' (line 106)' }).evaluate(link => {
    const icon = link.querySelector('img').getBoundingClientRect()
    const labelRange = document.createRange()
    labelRange.setStartAfter(link.querySelector('[data-markdown-link-icon]'))
    labelRange.setEndAfter(link.lastChild)
    const labels = [...labelRange.getClientRects()]
    return labels[0].top < icon.bottom && labels.at(-1).top > icon.bottom &&
      labels.every(rect => rect.right <= link.parentElement.getBoundingClientRect().right + 1)
  }), 'a long path wraps within the reader and its line number remains visible')
  console.log('PASS: Markdown file and website links wrap with their icons in prose and tables')

  for (const delimiter of ['$$', '\\[']) {
    const end = delimiter === '$$' ? '$$' : '\\]'
    for (const prefix of ['', '> ', '- ']) {
      const lines = [delimiter, 'x^2', '', '+y', end]
      const value = lines.map((line, i) => (prefix === '- ' && i ? '  ' : prefix) + line).join('\n')
      await render(value, true)
      await count(1)
      assert.equal(await page.locator('[data-math-fallback]').count(), 0, 'container display math survives blank lines')
    }
  }
  console.log('PASS: code/escape/currency isolation and nested multi-line formulas')

  const notebookQuote = String.raw`#### Prior

> $p(\theta)$: prior.

#### Likelihood

> Given independent observations $y_1,\ldots,y_n$:
>
> $$
L(\theta\mid y)
=
p(y\mid\theta)
=
\prod_{i=1}^n p(y_i\mid\theta).
$$

#### Posterior

> $p(\theta\mid y)$: posterior.

#### Evidence

> $$
p(y)
=
\int p(y\mid\theta)p(\theta)\,d\theta.
$$
>
> A normalizing constant.
`
  for (const streaming of [false, true]) {
    await render(notebookQuote, streaming, 500)
    await count(5)
    assert.equal(await page.locator('[data-math-fallback]').count(), 0)
    assert.equal(await page.locator('h4').count(), 4, 'headings after quoted math remain Markdown')
    assert.equal(await page.locator('h1,h2').count(), 0, 'formula equals signs cannot turn into setext headings')
    assert.equal(await page.locator('blockquote [data-math-rendered=display]').count(), 2)
  }
  for (const protectedSource of [
    '```md\n> $$\nx\n$$\n```', '~~~\n> $$\nx\n$$\n~~~',
    '`code\n> $$\nx\n$$\nend`', '    > $$\n    x\n    $$',
    '> $$\nunfinished\n\n## Following paragraph\n\n$$\ny\n$$'
  ]) assert.equal(await page.evaluate(source => window.normalizeQuotedMath(source), protectedSource), protectedSource,
    'quoted-math compatibility cannot rewrite code or cross paragraph boundaries')
  await render('> > \\[\nx\n=\ny\n\\]\n\n#### After nested quote')
  await count(1)
  assert.equal(await page.locator('blockquote blockquote math').count(), 1)
  assert.equal(await page.locator('h4').count(), 1)
  console.log('PASS: Jupyter lazy quote formulas, following Markdown, nested quotes and code isolation')

  for (const formula of ['x', 'p(\\theta)', 'p(y\\mid\\theta)', 'x_i^2', '\\frac{a}{b}']) {
    await render(`Text before $${formula}$ after 中文。`)
    await count(1)
    const baseline = await page.locator('[data-math-rendered=inline]').evaluate(e => {
      const marker = () => {
        const span = document.createElement('span')
        span.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;vertical-align:baseline'
        return span
      }
      const inner = marker(), outer = marker()
      e.firstElementChild.append(inner)
      e.after(outer)
      const offset = inner.getBoundingClientRect().top - outer.getBoundingClientRect().top
      inner.remove(); outer.remove()
      return offset
    })
    assert.ok(Math.abs(baseline) < 0.5, `${formula} shares the prose baseline (${baseline}px offset)`)
  }
  console.log('PASS: native inline baseline, including subscripts, superscripts and fractions')

  if (process.env.PI_MATH_NOTEBOOK_PATH) {
    const text = await readFile(process.env.PI_MATH_NOTEBOOK_PATH, 'utf8')
    await page.evaluate(text => window.renderNotebook(text), text)
    try { await page.waitForSelector('[data-notebook-cell="8"] math', { state: 'attached' }) }
    catch (error) { throw new Error(`${await page.locator('body').innerText()}\n${errors.join('\n')}`, { cause: error }) }
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('[data-math-fallback]').count(), 0, 'real Notebook formulas all render')
    assert.equal(await page.locator('[data-notebook-cell="8"] h4').count(), 4)
    assert.equal(await page.locator('[data-notebook-cell="8"] math').count(), 10)
    if (process.env.PI_MATH_SCREENSHOT_DIR) {
      for (const dark of [false, true]) {
        await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), dark)
        await page.locator('[data-notebook-cell="8"]').screenshot({path:join(process.env.PI_MATH_SCREENSHOT_DIR, `notebook-${dark ? 'dark' : 'light'}.png`)})
      }
    }
    console.log(`PASS: reported Notebook through FileNotebook (${await page.locator('math').count()} formulas)`)
  }

  // The blank line is inside math: no partial formula may be frozen as a
  // stable block, and its source stays readable until its delimiter arrives.
  const prefix = '$stable_{42}$\n\n'
  const partial = prefix + '$$\n\\frac{a}{b}\n\n+ c'
  await render(partial, true)
  await count(1)
  assert.ok((await page.locator('[data-math-fallback]').innerText()).includes('\\frac{a}{b}'))
  assert.deepEqual(await page.evaluate(s => window.splitMarkdownBlocks(s), partial), { stable: [prefix], tail: partial.slice(prefix.length) })
  await render(partial + '\n$$', true)
  await count(2)
  const streamingHTML = await page.locator('math').evaluateAll(nodes => nodes.map(e => e.outerHTML))
  await render(partial + '\n$$')
  await count(2)
  assert.deepEqual(await page.locator('math').evaluateAll(nodes => nodes.map(e => e.outerHTML)), streamingHTML, 'streamed and final math agree')

  await page.evaluate(() => window.instrumentMath())
  const history = Array.from({ length: 80 }, (_, i) => `$p_{${i}}=\\sqrt{${i + 2}}$\n\n`).join('')
  await render(history + 'tail', true)
  await count(80)
  assert.equal(await page.evaluate(() => window.mathCalls), 80)
  await page.evaluate(() => { window.stableMath = document.querySelector('math') })
  const timings = await page.evaluate(history => {
    const values = []
    for (let i = 0; i < 40; i++) {
      const begin = performance.now()
      window.renderFixture(history + 'tail '.repeat(i + 1), true)
      values.push(performance.now() - begin)
    }
    return values.sort((a,b) => a-b)
  }, history)
  assert.equal(await page.evaluate(() => window.mathCalls), 80, '40 deltas never re-typeset 80 historical formulas')
  assert.equal(await page.evaluate(() => window.stableMath === document.querySelector('math')), true, 'history DOM stays mounted')
  await render('switch tabs')
  await render(history)
  await count(80)
  assert.equal(await page.evaluate(() => window.mathCalls), 80, 'tab remount reuses bounded shared cache')
  console.log(`PASS: streaming/caching; 80 formulas + 40 deltas, median ${timings[20].toFixed(2)}ms, p95 ${timings[38].toFixed(2)}ms per update`)

  const wide = Array.from({length:60}, (_,i) => `x_{${i}}`).join(' + ')
  for (const display of [false, true]) for (const width of [280, 640]) {
    await render(display ? `$$\n${wide}\n$$` : `$${wide}$`, false, width)
    await count(1)
    await page.locator('[data-math-rendered]').evaluate(async e => {
      e.scrollLeft = 0
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-math-rendered]')).maskImage !== 'none')
    const dimensions = await page.locator('[data-math-rendered]').evaluate(e => {
      const fixture = document.querySelector('#fixture')
      return { width:e.clientWidth, scroll:e.scrollWidth, frame:fixture.clientWidth, overflow:fixture.scrollWidth, scrollbar:getComputedStyle(e).scrollbarWidth }
    })
    assert.ok(dimensions.scroll > dimensions.width)
    assert.ok(dimensions.overflow <= dimensions.frame + 1, 'long formulas cannot widen chat/sidebar')
    assert.equal(dimensions.scrollbar, 'none')
    await page.locator('[data-math-rendered]').evaluate(e => { e.dataset.startMask = getComputedStyle(e).maskImage; e.scrollLeft = e.scrollWidth })
    await page.waitForFunction(() => {
      const e = document.querySelector('[data-math-rendered]')
      return e.scrollLeft > 0 && getComputedStyle(e).maskImage !== e.dataset.startMask
    })
  }
  console.log('PASS: narrow/wide scrollports, hidden scrollbars and edge fades')

  for (const source of [String.raw`\notARealCommand{x}`, String.raw`\def\x{\x}\x`, 'x'.repeat(16_385),
    String.raw`\begin{psmallmatrix}1\end{bsmallmatrix}`, String.raw`\begin{psmallmatrix}1`,
    String.raw`\begin{psmallmatrix*}[z]1\end{psmallmatrix*}`, String.raw`\begin{cases*}1&a&b\end{cases*}`]) {
    await render(`$${source}$`)
    await page.waitForSelector('[data-math-fallback]')
    assert.ok((await page.locator('#fixture').textContent()).includes(source))
  }
  await render(String.raw`$\href{javascript:alert(1)}{click}$ $\includegraphics{https://example.com/leak.png}$ $\text{<img src=x onerror=alert(1)>}$`)
  await page.waitForFunction(() => document.querySelectorAll('[data-math-rendered]').length === 3)
  assert.equal(await page.locator('#fixture a, #fixture img, #fixture script').count(), 0)
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.startsWith('https://example.com/'))), false)
  console.log('PASS: malformed/oversized/macro-loop fallback, untrusted TeX, no network resources')

  const replySource = [
    '# 同步功能验收', '',
    '搜索和后台同步均已通过首轮验证。[查看检查结果](#检查结果)。', '',
    '## 检查结果', '',
    '以连接中断后的恢复时间为准，沿用正式环境的重试配置。', '',
    '| 场景 | 延迟 | 结果 |', '| --- | ---: | --- |',
    '| 正常连接 | 180 ms | **通过** |', '| 网络恢复 | 420 ms | **通过** |', '| 离线编辑 | — | 待复测 |', '',
    '> 测试记录：网络恢复后，客户端按原顺序提交待同步的更改。', '>',
    '> 同一条更改只在服务端出现一次。', '',
    '> [!TIP]', '> 用 `--dry-run` 先查看待同步项目。', '',
    '> [!WARNING]', '> 离线复测前请保留缓存，避免清掉待同步的更改。', '',
    '### 发布前清单', '',
    '- [x] 验证连接恢复后，系统按原顺序重试，并在日志中记录每一次同步的开始时间和最终结果。',
    '- [ ] 复测离线编辑', '  - 检查重启后的本地缓存', '',
    '---', '', '验证记录随构建产物一起归档。'
  ].join('\n')
  const replyLayout = () => page.locator('[data-markdown]').evaluate(root => {
    const heading = root.querySelector('h2')
    const gap = (first, second) => second.getBoundingClientRect().top - first.getBoundingClientRect().bottom
    const check = root.querySelector('input[type="checkbox"]')
    const marker = check.parentElement
    const range = document.createRange()
    range.setStartAfter(marker)
    range.setEnd(marker.parentElement, marker.parentElement.childNodes.length)
    const lines = [...range.getClientRects()].filter(rect => rect.width > 0)
    return {
      sectionGap: gap(heading.previousElementSibling, heading),
      headingGap: gap(heading, heading.nextElementSibling),
      wrapOffsets: lines.map(rect => rect.left - lines[0].left),
      markerClearance: lines[0].left - check.getBoundingClientRect().right
    }
  })
  await render(replySource, false, 340)
  const previewLayout = await replyLayout()
  assert.ok(previewLayout.sectionGap > previewLayout.headingGap, 'a section heading stays with the paragraph below it')
  assert.ok(previewLayout.wrapOffsets.length > 1 && previewLayout.wrapOffsets.every(offset => Math.abs(offset) < 1),
    'wrapped checklist text aligns in a narrow reader')
  assert.ok(previewLayout.markerClearance > 0, 'the read-only checkbox fits in the list gutter')
  for (const streaming of [false, true]) {
    await render(replySource, streaming, 340, true)
    assert.deepEqual(await replyLayout(), previewLayout, 'reply wrappers and streaming preserve Markdown spacing and indentation')
  }
  if (process.env.PI_MATH_SCREENSHOT_DIR) {
    await render(replySource + '[^report]\n\n[^report]: 延迟采用最近三轮测试的中位数。', false, 600, true)
    await page.evaluate(() => window.setFixtureLocale('zh-CN'))
    await page.getByText('技巧', { exact: true }).waitFor()
    for (const dark of [false, true]) {
      await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), dark)
      await page.locator('#fixture').screenshot({path: join(process.env.PI_MATH_SCREENSHOT_DIR, `markdown-${dark ? 'dark' : 'light'}.png`)})
    }
  }
  console.log('PASS: Markdown section rhythm and hanging checklists match in the reader, chat and streaming replies')
  assert.deepEqual(errors, [], 'no renderer exceptions')
  assert.deepEqual(await page.evaluate(() => window.caughtErrors), [], 'no hidden Markdown failures')

  const assets = join(temporary, 'dist/assets')
  const files = await readdir(assets)
  const engine = files.find(name => /^temml-.*\.js$/.test(name))
  if (engine) {
    const bytes = await readFile(join(assets, engine))
    console.log(`Math engine chunk: ${(bytes.length/1024).toFixed(1)} KiB, gzip ${(gzipSync(bytes).length/1024).toFixed(1)} KiB (lazy)`)
  }
} finally {
  await app?.close()
  await rm(temporary, {recursive:true, force:true})
}
